"""Conservative ownership checks for optional hidden Office verification."""
import json
import subprocess


def powerpoint_processes():
    command = r"""
Get-CimInstance Win32_Process -Filter "Name='POWERPNT.EXE'" | ForEach-Object {
    [pscustomobject]@{
        pid = [int]$_.ProcessId
        automation = [bool]($_.CommandLine -match '(?i)[/-]embedding\s*$')
    }
} | ConvertTo-Json -Compress
"""
    result = subprocess.check_output(
        ["powershell.exe", "-NoProfile", "-Command", command],
        creationflags=subprocess.CREATE_NO_WINDOW,
    ).decode().strip()
    if not result:
        return []
    rows = json.loads(result)
    return rows if isinstance(rows, list) else [rows]


def exclusively_owned(pid, rows, visible, presentations):
    return (len(rows) == 1 and rows[0]["pid"] == pid and
            rows[0]["automation"] is True and visible == 0 and presentations == 0)


def start_powerpoint(client):
    if powerpoint_processes():
        raise RuntimeError("PowerPoint is already running. This optional check was deferred.")
    app = client.DispatchEx("PowerPoint.Application")
    rows = powerpoint_processes()
    pid = rows[0]["pid"] if len(rows) == 1 else None
    if not exclusively_owned(pid, rows, app.Visible, app.Presentations.Count):
        raise RuntimeError("PowerPoint ownership is ambiguous. The application was retained.")
    return app, pid


def close_powerpoint(app, pid):
    if exclusively_owned(pid, powerpoint_processes(), app.Visible, app.Presentations.Count):
        app.Quit()
        return True
    return False
