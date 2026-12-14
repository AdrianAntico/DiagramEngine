from diagramengine import Diagram, Node, Edge, Export
import pytest


def test_actionable_diagnostics(tmp_path):
    with pytest.raises(ValueError, match='Duplicate node identity.*review.*unique'):
        Diagram([Node('review'), Node('review')])
    with pytest.raises(ValueError, match='missing.*existing id'):
        Diagram([Node('review')], [Edge('e', 'review', 'missing')])
    with pytest.raises(ValueError, match='extension'):
        Export(Diagram(), tmp_path / 'wrong.html', format='')

def test_embedding_contract():
    from diagramengine import AssetParts, Assets, ValidateAppearance, ThemeParams, NodeStyleParams
    parts = AssetParts()
    assert str(Assets()) == (f'<style{parts["style_attr"]}>{parts["style"]}</style>'
                             f'<script{parts["script_attr"]}>{parts["script"]}</script>')
    assert ValidateAppearance(ThemeParams(), [NodeStyleParams()])
    with pytest.raises(ValueError, match="node_styles|NodeStyleParams"):
        ValidateAppearance(ThemeParams(), "red")
