"""Advisory Intelligence package adapters for DiagramEngine operator plans."""

from importlib import import_module


def structured_tool_guidance(declared_goals, correction_scope):
    receipt = {"owner": "CommunicationIntelligence", "status": "unavailable"}
    try:
        owner = import_module("communicationintelligence")
        tool_brief = owner.tool_brief
    except (ImportError, AttributeError):
        return {"directives": [], "receipt": receipt}
    receipt["version"] = getattr(owner, "__version__", None)
    try:
        brief = tool_brief(declared_goals=declared_goals, correction_scope=correction_scope)
        receipt.update(schema=brief["schema"], status=brief["status"], basis=brief["basis"])
        directives = [line for line in brief["instructions"] if isinstance(line, str) and len(line) <= 300][:2]
        return {"directives": directives, "receipt": receipt}
    except (KeyError, TypeError, ValueError, OSError) as error:
        receipt.update(status="error", error_type=type(error).__name__)
        return {"directives": [], "receipt": receipt}


def communication_guidance(request):
    """Return optional brief constraints and their owner receipt."""
    receipt = {"owner": "CommunicationIntelligence", "status": "not_applicable"}
    result = {"directives": [], "receipt": receipt}
    if not isinstance(request, str) or not request.strip() or len(request) > 4096:
        return result

    try:
        owner = import_module("communicationintelligence")
    except ModuleNotFoundError as error:
        receipt.update(status="unavailable" if error.name == "communicationintelligence" else "error")
        return result
    except (ImportError, OSError) as error:
        receipt.update(status="error", error_type=type(error).__name__)
        return result

    receipt["version"] = getattr(owner, "__version__", None)
    try:
        params = owner.BriefParams(audience="technical", medium="document", intent="instruction",
                                   representation="diagram", depth="brief", tone="direct",
                                   participation="auto")
        brief = owner.brief(request, params=params)
        receipt.update(schema=brief.get("schema"), outcome=brief.get("code"))
        if brief.get("schema") != "ci_brief_v1" or brief.get("operation") != "BRIEF":
            receipt["status"] = "refused"
            return result
        receipt.update(intervention=brief["intervention"]["id"], strategy=brief["strategy"]["id"],
                       verdict=owner.check_brief(brief)["verdict"])
        if receipt["verdict"] != "MET":
            receipt["status"] = "refused"
            return result
        # Evidence constraints apply to interpreting the request. The caller
        # still supplies DiagramEngine's native editing schema separately.
        directives = [line for line in brief["evidence"]["constraints"]
                      if isinstance(line, str) and 0 < len(line) <= 240][:3]
        result["directives"] = directives
        receipt["status"] = "applied" if directives else "no_guidance"
    except (OSError, ImportError, KeyError, TypeError, ValueError, AttributeError) as error:
        receipt.update(status="error", error_type=type(error).__name__)
    return result


def _identity(kind, value):
    if kind not in ("node", "edge"):
        return None
    if type(value) is str and value:
        return (kind, "string", value)
    if type(value) in (float, int) and -(2**53 - 1) <= value <= 2**53 - 1 and value == int(value):
        return (kind, "number", int(value))
    return None


def _references(action):
    action_type = action.get("action_type")
    kind = action.get("kind") if action_type in ("set_label", "set_style") else "node"
    if action_type == "add_connection":
        yield kind, "source", action.get("source")
        yield kind, "target", action.get("target")
    if action_type in ("add_node", "move_section"):
        yield kind, "parent", action.get("parent")
    if action_type == "set_label":
        yield kind, "id", action.get("id")
    fields = ("ids", "fixed") if action_type == "arrange" else ("ids",)
    if action_type in ("set_style", "arrange", "group", "move_section"):
        for field in fields:
            ids = action.get(field)
            if isinstance(ids, list):
                for index, value in enumerate(ids[:50]):
                    yield kind, f"{field}[{index}]", value


def review_plan_dependencies(actions):
    """Compile the declared step dependency graph without editing a diagram.

    Only dependencies on uniquely declared producers are examined. Producer
    order is a DiagramEngine observation. The owner compiler critiques the
    directed dependencies, including cycles in those declarations.
    """
    result = {"owner": "ReasoningIntelligence", "scope": "declared_action_dependencies",
              "status": "not_applicable", "order_issues": [], "diagnostics": [],
              "compilation_status": None}
    if not isinstance(actions, list) or not 1 <= len(actions) <= 20 or not all(isinstance(a, dict) for a in actions):
        return result

    producers = {}
    for step, action in enumerate(actions, 1):
        action_type = action.get("action_type")
        if action_type in ("add_node", "group", "add_connection"):
            identity = _identity("edge" if action_type == "add_connection" else "node", action.get("id"))
            if identity is not None:
                producers.setdefault(identity, []).append(step)

    dependencies = set()
    for consumer, action in enumerate(actions, 1):
        for kind, field, value in _references(action):
            steps = producers.get(_identity(kind, value), [])
            if len(steps) != 1:
                continue
            producer = steps[0]
            dependencies.add((producer, consumer))
            if producer >= consumer:
                result["order_issues"].append({
                    "code": "ACTION_DEPENDENCY_ORDER", "consumer": consumer,
                    "producer": producer, "field": field, "kind": kind, "id": value,
                    "hint": "A typed reference needs its producing action to appear earlier.",
                })

    if not dependencies:
        return result
    result["dependency_count"] = len(dependencies)

    try:
        owner = import_module("reasoningintelligence")
    except ModuleNotFoundError as error:
        result["status"] = "unavailable" if error.name == "reasoningintelligence" else "error"
        return result
    except (ImportError, OSError) as error:
        result.update(status="error", error_type=type(error).__name__)
        return result

    result["version"] = getattr(owner, "__version__", None)
    try:
        author, case = "DiagramEngine", "operator-plan"
        claims = [owner.rsn_object("observation", f"Action {step} is declared in the supplied plan.",
                                   author, case, status="observed")
                  for step in range(1, len(actions) + 1)]
        inferences = [owner.inference("depends_on_assumption", claims[producer - 1]["object_id"],
                                      claims[consumer - 1]["object_id"], "deductive",
                                      f"Action {consumer} uses an identity declared by action {producer}.", author)
                      for producer, consumer in sorted(dependencies)]
        compilation = owner.compile(claims, inferences, case_id=case)
        if compilation.get("schema_version") != "rsn_compilation_v1" or compilation.get("ok") is not True:
            result["status"] = "refused"
            return result
        result.update(status="reviewed", schema=compilation["schema_version"],
                      compilation_status=compilation["compilation_status"],
                      diagnostics=compilation["diagnostics"], fingerprint=compilation["fingerprint"],
                      confidence=compilation.get("confidence"), executes=compilation.get("executes"))
    except (OSError, ImportError, KeyError, TypeError, ValueError, AttributeError) as error:
        result.update(status="error", error_type=type(error).__name__)
    return result
