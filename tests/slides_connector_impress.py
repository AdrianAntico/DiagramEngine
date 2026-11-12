"""Rendered Impress edits for tests/test_slides_connector_roundtrip.py.

Python 3.8 compatible. The editing process calls setPosition and store only.
It does not read or write StartGluePointIndex, EndGluePointIndex, StartShape
or EndShape. Measurement runs in a separate process and does not store.
"""
from __future__ import print_function

import argparse
import json
import os
import signal
import subprocess
import sys
import time


MOVE_X = 800
MOVE_Y = 400


def property_value(name, value):
    from com.sun.star.beans import PropertyValue
    item = PropertyValue()
    item.Name = name
    item.Value = value
    return item


def walk(container, found):
    for index in range(container.getCount()):
        shape = container.getByIndex(index)
        found.append(shape)
        try:
            grouped = shape.supportsService('com.sun.star.drawing.GroupShape')
        except Exception:
            grouped = False
        if grouped:
            walk(shape, found)
    return found


def side_center(shape, glue_index):
    # Impress roundRect glue order is top, right, bottom, left.
    # The documented OOXML order is top, left, bottom, right.
    lo_to_oox = {0: 0, 1: 3, 2: 2, 3: 1}
    documented = lo_to_oox[int(glue_index)]
    position = shape.getPosition()
    size = shape.getSize()
    x, y = position.X, position.Y
    width, height = size.Width, size.Height
    if documented == 0:
        return (x + width / 2.0, y)
    if documented == 1:
        return (x, y + height / 2.0)
    if documented == 2:
        return (x + width / 2.0, y + height)
    return (x + width, y + height / 2.0)


def show_slides(document):
    controller = document.getCurrentController()
    pages = document.getDrawPages()
    for index in range(pages.getCount()):
        controller.setCurrentPage(pages.getByIndex(index))
        time.sleep(0.75)


def connect(port):
    import uno
    context = uno.getComponentContext()
    resolver = context.ServiceManager.createInstanceWithContext(
        'com.sun.star.bridge.UnoUrlResolver', context)
    last = None
    for _ in range(80):
        try:
            remote = resolver.resolve(
                'uno:socket,host=127.0.0.1,port=%d;urp;StarOffice.ComponentContext' % port)
            desktop = remote.ServiceManager.createInstanceWithContext(
                'com.sun.star.frame.Desktop', remote)
            return desktop
        except Exception as error:
            last = error
            time.sleep(0.25)
    raise RuntimeError('UNO socket did not open: %s' % last)


def start_soffice(soffice, port, display):
    profile = os.path.join(os.environ.get('TMPDIR', '/tmp'), 'lo-impress-%d' % port)
    os.makedirs(profile, exist_ok=True)
    program = os.path.dirname(os.path.abspath(soffice))
    env = os.environ.copy()
    env['DISPLAY'] = display
    env['SAL_USE_VCLPLUGIN'] = 'gen'
    env['HOME'] = profile
    env['LD_LIBRARY_PATH'] = program + os.pathsep + env.get('LD_LIBRARY_PATH', '')
    command = [
        soffice,
        '--norestore',
        '--nologo',
        '--nofirststartwizard',
        '--nolockcheck',
        '-env:UserInstallation=file://%s' % profile,
        '--accept=socket,host=127.0.0.1,port=%d;urp;StarOffice.ComponentContext' % port,
    ]
    process = subprocess.Popen(
        command, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    return process, profile


def stop_soffice(process, desktop):
    try:
        desktop.terminate()
    except Exception:
        pass
    try:
        os.killpg(process.pid, signal.SIGTERM)
    except Exception:
        pass
    try:
        process.wait(timeout=15)
    except Exception:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except Exception:
            pass


def load(desktop, path):
    import uno
    return desktop.loadComponentFromURL(uno.systemPathToFileUrl(os.path.abspath(path)), '_blank', 0, ())


def move_shapes(document, suffix):
    from com.sun.star.awt import Point
    pages = document.getDrawPages()
    moved = []
    for index in range(pages.getCount()):
        for shape in walk(pages.getByIndex(index), []):
            name = shape.getName() if hasattr(shape, 'getName') else ''
            if not name.endswith(suffix):
                continue
            position = shape.getPosition()
            shape.setPosition(Point(position.X + MOVE_X, position.Y + MOVE_Y))
            moved.append({'slide': index + 1, 'name': name})
    return moved


def measure(document):
    import math
    pages = document.getDrawPages()
    rows = []
    controller = document.getCurrentController()
    for index in range(pages.getCount()):
        controller.setCurrentPage(pages.getByIndex(index))
        time.sleep(0.75)
        for shape in walk(pages.getByIndex(index), []):
            try:
                connector = shape.supportsService('com.sun.star.drawing.ConnectorShape')
            except Exception:
                connector = False
            if not connector:
                continue
            row = {
                'slide': index + 1,
                'name': shape.getName(),
                'edge_kind': str(shape.EdgeKind),
                'start_shape': shape.StartShape.getName() if shape.StartShape else None,
                'end_shape': shape.EndShape.getName() if shape.EndShape else None,
                'start_glue': int(shape.StartGluePointIndex),
                'end_glue': int(shape.EndGluePointIndex),
            }
            for end, point, glue, attached in (
                ('start', shape.StartPosition, shape.StartGluePointIndex, shape.StartShape),
                ('end', shape.EndPosition, shape.EndGluePointIndex, shape.EndShape),
            ):
                if attached is None or int(glue) < 0:
                    row[end + '_emu'] = None
                    continue
                site = side_center(attached, glue)
                row[end + '_emu'] = int(round(math.hypot((point.X - site[0]) * 360.0, (point.Y - site[1]) * 360.0)))
            rows.append(row)
    return rows


def store(document, path):
    import uno
    document.storeToURL(
        uno.systemPathToFileUrl(os.path.abspath(path)),
        (property_value('FilterName', 'Impress MS PowerPoint 2007 XML'), property_value('Overwrite', True)),
    )


def run(args):
    import socket
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    process, _profile = start_soffice(args.soffice, port, args.display)
    desktop = None
    report = {'mode': args.mode, 'ok': False}
    try:
        desktop = connect(port)
        document = load(desktop, args.src)
        time.sleep(1.0)
        show_slides(document)
        if args.mode == 'measure':
            report['connectors'] = measure(document)
            document.setModified(False)
            document.close(True)
        else:
            suffix = ':component' if args.mode == 'move-group' else args.suffix
            report['moved'] = move_shapes(document, suffix)
            if not report['moved']:
                raise RuntimeError('no shape matched %s' % suffix)
            show_slides(document)
            if not args.dst:
                raise RuntimeError('edit mode requires --dst')
            store(document, args.dst)
            document.close(True)
        report['ok'] = True
    finally:
        with open(args.report, 'w', encoding='utf-8') as handle:
            json.dump(report, handle)
        if desktop is not None:
            stop_soffice(process, desktop)
        else:
            stop_soffice(process, None)
    return 0 if report['ok'] else 1


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--soffice', required=True)
    parser.add_argument('--src', required=True)
    parser.add_argument('--dst', default='')
    parser.add_argument('--report', required=True)
    parser.add_argument('--mode', choices=('move-node', 'move-group', 'measure'), required=True)
    parser.add_argument('--display', required=True)
    parser.add_argument('--suffix', default=':node:s:n2')
    args = parser.parse_args()
    try:
        return run(args)
    except Exception as error:
        fallback = {'mode': args.mode, 'ok': False, 'error': str(error)}
        try:
            with open(args.report, 'w', encoding='utf-8') as handle:
                json.dump(fallback, handle)
        except Exception:
            pass
        print(str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
