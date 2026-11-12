from diagramengine import Code, Export, Open, Save, Template, Update


def test_professional_starters_have_editable_native_content(tmp_path):
    cases = {
        "order-erd": ("order", "erd-entity", "customer_id"),
        "release-uml": ("controller", "uml-class", "submit(candidate)"),
        "strategy-map": ("goal", "plain", ""),
    }
    for starter, (target, kind, detail) in cases.items():
        diagram = Template(starter, id=7)
        node = next(node for node in diagram["nodes"] if node["id"] == target)
        assert node["NodeContentParams"]["kind"] == kind
        assert detail in node["NodeContentParams"]["details"]
        updated = Update(diagram, target, label="Revised label")
        assert updated["edges"] == diagram["edges"]
        assert diagram["id"] == updated["id"] == 7
        path = tmp_path / f"{starter}.json"
        Save(updated, path)
        assert Open(path) == updated
        output = {}
        exec(Code(updated, "python"), output)
        assert updated in output.values()
        assert Export(updated, tmp_path / f"{starter}.pptx")
