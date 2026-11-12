"""Export the three-node port diagram from the installed package."""
import sys
from pathlib import Path
from diagramengine import Diagram, Edge, EdgeParams, Export, Node, NodeParams, Port

def diagram():
    return Diagram([
        Node('source', 'Prepared source', NodeParams=NodeParams(x=20, y=20), ports=[
            Port('out', direction='output', value_type='Observation', label='readings')]),
        Node('check', 'Validate', NodeParams=NodeParams(x=20, y=150), ports=[
            Port('in', side='left', direction='input', value_type='Observation', label='sample'),
            Port('out', direction='output', value_type='Validated', label='result'),
            Port('note', direction='both', label='note')]),
        Node('report', 'Report', NodeParams=NodeParams(x=20, y=280), ports=[
            Port('in', side='left', direction='input', label='finding')]),
    ], [
        Edge('e1', 'source', 'check', EdgeParams=EdgeParams(source_port='out', target_port='in', routing='orthogonal')),
        Edge('e2', 'check', 'report', EdgeParams=EdgeParams(source_port='out', target_port='in', routing='orthogonal')),
    ], id='a11y-ports', title='Port accessibility')

if __name__ == '__main__':
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    Export(diagram(), folder / 'a11y-python.html')
