"""Optional Office verification must retain user-owned applications."""
import importlib.util
from pathlib import Path
from unittest.mock import Mock, patch

import pytest


spec = importlib.util.spec_from_file_location(
    "office_process", Path(__file__).parents[1] / "tools" / "office_process.py")
office = importlib.util.module_from_spec(spec)
spec.loader.exec_module(office)


@pytest.mark.parametrize("rows,visible,presentations", [
    ([], 0, 0),
    ([{"pid": 8, "automation": True}], 0, 0),
    ([{"pid": 7, "automation": False}], 0, 0),
    ([{"pid": 7, "automation": True}], -1, 0),
    ([{"pid": 7, "automation": True}], 0, 1),
    ([{"pid": 7, "automation": True}, {"pid": 8, "automation": True}], 0, 0),
])
def test_unknown_or_interactive_office_is_retained(rows, visible, presentations):
    assert not office.exclusively_owned(7, rows, visible, presentations)
    app = Mock(Visible=visible)
    app.Presentations.Count = presentations
    with patch.object(office, "powerpoint_processes", return_value=rows):
        assert not office.close_powerpoint(app, 7)
    app.Quit.assert_not_called()


def test_only_the_known_hidden_automation_process_can_quit():
    app = Mock(Visible=0)
    app.Presentations.Count = 0
    with patch.object(office, "powerpoint_processes", return_value=[{"pid": 7, "automation": True}]):
        assert office.close_powerpoint(app, 7)
    app.Quit.assert_called_once_with()


def test_existing_office_refuses_before_com_creation():
    client = Mock()
    with patch.object(office, "powerpoint_processes", return_value=[{"pid": 7, "automation": True}]):
        with pytest.raises(RuntimeError, match="already running"):
            office.start_powerpoint(client)
    client.DispatchEx.assert_not_called()


def test_ambiguous_new_instance_is_never_quit():
    client = Mock()
    client.DispatchEx.return_value.Visible = 0
    client.DispatchEx.return_value.Presentations.Count = 0
    with patch.object(office, "powerpoint_processes", side_effect=[[], []]):
        with pytest.raises(RuntimeError, match="ambiguous"):
            office.start_powerpoint(client)
    client.DispatchEx.return_value.Quit.assert_not_called()
