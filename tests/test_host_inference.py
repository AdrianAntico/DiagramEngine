import subprocess
from unittest.mock import Mock

import pytest

from diagramengine import host_inference


def test_windows_provider_uses_direct_interpreter_when_present(tmp_path):
    launcher = tmp_path / "bin" / "Rscript.exe"
    direct = launcher.parent / "x64" / launcher.name
    direct.parent.mkdir(parents=True)
    launcher.touch()
    assert host_inference._direct_windows_rscript(launcher) == launcher
    direct.touch()
    assert host_inference._direct_windows_rscript(launcher) == direct
    custom = launcher.with_name("custom-r.exe")
    assert host_inference._direct_windows_rscript(custom) == custom


def test_bridge_uses_installed_aw_and_filters_credentials(monkeypatch):
    child = Mock()
    child.communicate.return_value = (b'{"ok":true,"provider":"ollama","local":true,"models":[]}', None)
    child.poll.return_value = 0
    child.returncode = 0
    spawn = Mock(return_value=child)
    monkeypatch.setattr(host_inference.subprocess, "Popen", spawn)
    monkeypatch.setenv("OPENAI_API_KEY", "do-not-forward")
    monkeypatch.setenv("ANALYTICS_GENAI_API_KEY", "do-not-forward")
    monkeypatch.setenv("DIAGRAMENGINE_AW_R_LIBRARY", "owner-runtime")
    assert host_inference.local_models() == []
    args, kwargs = spawn.call_args
    assert "system.file('exec', 'aw-genai.R', package = 'AWGenAI')" in args[0][-1]
    assert "\n" not in args[0][-1]
    assert kwargs["env"]["DIAGRAMENGINE_AW_R_LIBRARY"] == "owner-runtime"
    assert not any(key.endswith("API_KEY") for key in kwargs["env"])
    assert child.communicate.call_args.args == (b'{"operation":"models"}\n',)


def test_cancel_terminates_only_the_request_process(monkeypatch):
    child = Mock()
    child.communicate.side_effect = [subprocess.TimeoutExpired("Rscript", .2), (b"", None)]
    child.poll.return_value = None
    monkeypatch.setattr(host_inference.subprocess, "Popen", Mock(return_value=child))
    cancel = iter([False, False, True])
    with pytest.raises(host_inference.InferenceRefusal) as failure:
        host_inference.request_aw({"operation": "models"}, interrupted=lambda: next(cancel))
    assert failure.value.code == "canceled"
    child.kill.assert_called_once_with()


@pytest.mark.parametrize("change", [{"local": False}, {"provider": "openai"}, {"model": "other"}])
def test_explicit_local_receipt_cannot_switch_provider_or_model(change):
    with pytest.raises(host_inference.InferenceRefusal, match="did not match"):
        host_inference.require_success({
            "ok": True, "provider": "ollama", "local": True, "model": "selected", **change,
        }, model="selected")
