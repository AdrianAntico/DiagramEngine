"""Consume the installed AW provider service without importing the AW application."""

import argparse
import json
import os
from pathlib import Path
from shutil import which
import subprocess
import sys
from time import monotonic


_MAX_RESULT = 1024 * 1024
_MAX_REQUEST = 4 * 1024 * 1024
_ACTIVE_ENV = {
    "SYSTEMROOT", "WINDIR", "PATH", "PATHEXT", "TEMP", "TMP", "TMPDIR", "USERPROFILE",
    "HOME", "HOMEDRIVE", "HOMEPATH", "LANG", "LC_ALL", "LC_CTYPE", "APPDATA", "LOCALAPPDATA",
    "AWGENAI_LOCAL_BASE_URL", "AWGENAI_LM_STUDIO_BASE_URL", "DIAGRAMENGINE_AW_R_LIBRARY",
    "COMSPEC", "SYSTEMDRIVE", "OS", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE",
    "PROCESSOR_IDENTIFIER", "PROCESSOR_LEVEL", "PROCESSOR_REVISION", "COMPUTERNAME",
    "USERNAME", "USERDOMAIN", "ALLUSERSPROFILE", "PROGRAMDATA", "PROGRAMFILES",
    "PROGRAMFILES(X86)", "PROGRAMW6432", "COMMONPROGRAMFILES", "COMMONPROGRAMFILES(X86)",
    "COMMONPROGRAMW6432", "PUBLIC",
}
# The Windows Rscript front end expects an expression on one command line.
_DRIVER = (
    "lib <- Sys.getenv('DIAGRAMENGINE_AW_R_LIBRARY'); "
    "if (nzchar(lib)) .libPaths(c(lib, .libPaths())); "
    "if (!requireNamespace('AWGenAI', quietly = TRUE)) quit(status = 3L); "
    "cli <- system.file('exec', 'aw-genai.R', package = 'AWGenAI'); "
    "if (!nzchar(cli)) quit(status = 3L); "
    "sys.source(cli, new.env(parent = baseenv()))"
)


class InferenceRefusal(RuntimeError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def _direct_windows_rscript(launcher):
    if launcher.name.lower() == "rscript.exe" and launcher.parent.name.lower() == "bin":
        # The outer Windows launcher can leave its R subprocess and pipes
        # alive after cancellation. Start the interpreter we will terminate.
        direct = launcher.parent / "x64" / "Rscript.exe"
        if direct.is_file():
            return direct
    return launcher


def _provider_executable():
    override = os.environ.get("DIAGRAMENGINE_AW_RSCRIPT")
    if os.name != "nt":
        return override or "Rscript"
    bundled = Path(sys.executable).parent.parent / "R" / "bin" / "Rscript.exe"
    launcher = override or (str(bundled) if bundled.is_file() else which("Rscript"))
    return str(_direct_windows_rscript(Path(launcher))) if launcher else "Rscript"


def request_aw(request, *, interrupted=None, timeout=65):
    """Run one request through AWGenAI. The subprocess never receives account credentials."""
    if interrupted is not None and interrupted():
        raise InferenceRefusal("canceled", "Local inference was canceled.")
    encoded = json.dumps(request, ensure_ascii=True, allow_nan=False, separators=(",", ":")).encode("ascii")
    if len(encoded) > _MAX_REQUEST:
        raise InferenceRefusal("request_too_large", "The AW request exceeds 4 MiB.")
    env = {key: value for key, value in os.environ.items() if key.upper() in _ACTIVE_ENV}
    # An explicit isolated test library can be added by the trusted launcher.
    # Ordinary standalone operation uses only the bundled R library.
    env.update(R_LIBS_SITE="NULL", R_LIBS_USER="NULL")
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    try:
        child = subprocess.Popen(
            [_provider_executable(), "--vanilla", "-e", _DRIVER], stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env, creationflags=flags,
        )
    except OSError as error:
        raise InferenceRefusal("aw_service_unavailable", "Install the optional AWGenAI runtime to use local models.") from error
    deadline = monotonic() + timeout
    try:
        pending = encoded + b"\n"
        while True:
            if interrupted is not None and interrupted():
                raise InferenceRefusal("canceled", "Local inference was canceled.")
            remaining = deadline - monotonic()
            if remaining <= 0:
                raise InferenceRefusal("timeout", "The AW local inference request timed out.")
            try:
                response, _ = child.communicate(pending, timeout=min(.2, remaining))
                break
            except subprocess.TimeoutExpired:
                pending = None
    finally:
        if child.poll() is None:
            child.kill()
            child.communicate()
    if child.returncode == 3:
        raise InferenceRefusal("aw_service_unavailable", "Install the optional AWGenAI runtime to use local models.")
    if child.returncode or not response or len(response) > _MAX_RESULT:
        raise InferenceRefusal("aw_service_failed", "The AW inference service returned no bounded response.")
    try:
        result = json.loads(response)
    except (ValueError, RecursionError) as error:
        raise InferenceRefusal("aw_service_failed", "The AW inference response is invalid JSON.") from error
    if not isinstance(result, dict) or type(result.get("ok")) is not bool:
        raise InferenceRefusal("aw_service_failed", "The AW inference response is invalid.")
    return result


def require_success(result, *, model=None):
    if not isinstance(result, dict) or type(result.get("ok")) is not bool:
        raise InferenceRefusal("invalid_receipt", "The AW service returned an invalid inference receipt.")
    if not result["ok"]:
        raise InferenceRefusal(result.get("code") or "inference_refused",
                               str(result.get("message") or "The AW inference service refused the request.")[:500])
    if (result.get("local") is not True or result.get("provider") != "ollama"
            or (model is not None and result.get("model") != model)):
        raise InferenceRefusal("unexpected_provider", "The requested local Ollama provider and model did not match.")
    return result


def local_models(infer=request_aw):
    result = require_success(infer({"operation": "models"}))
    models = result.get("models")
    if not isinstance(models, list) or any(not isinstance(row, dict) or not isinstance(row.get("id"), str)
                                          for row in models):
        raise InferenceRefusal("invalid_models", "The AW service returned an invalid model list.")
    return models


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("--cancel-file")
    args = parser.parse_args()
    from .vision import _bounded, _decode

    interrupted = Path(args.cancel_file).exists if args.cancel_file else None
    try:
        result = request_aw(_decode(_bounded(args.input, _MAX_REQUEST)), interrupted=interrupted)
    except InferenceRefusal as error:
        result = {"ok": False, "code": error.code, "message": str(error)}
    with Path(args.output).open("x", encoding="utf-8") as output:
        json.dump(result, output, ensure_ascii=False, allow_nan=False)


if __name__ == "__main__":
    main()
