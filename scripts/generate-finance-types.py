"""Generate the admin finance DTOs from the backend OpenAPI contract."""

import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
contract = Path(sys.argv[1]) if len(sys.argv)>1 else root.parent / "backend/docs-api/companies.openapi.json"
schemas = json.loads(contract.read_text())["components"]["schemas"]
def render(schema):
    if "oneOf" in schema:
        return " | ".join(render(item) for item in schema["oneOf"])
    if "$ref" in schema:
        result = schema["$ref"].split("/")[-1]
    elif "enum" in schema:
        result = " | ".join(json.dumps(value) for value in schema["enum"])
    elif schema.get("type") == "array":
        result = "(" + render(schema["items"]) + ")[]"
    elif schema.get("type") == "object" and "additionalProperties" in schema and not schema.get("properties"):
        extra = schema["additionalProperties"]
        result = "Record<string, " + (render(extra) if isinstance(extra, dict) else "unknown") + ">"
    elif schema.get("type") == "object" or "properties" in schema:
        required = schema.get("required", [])
        result = (
            "{\n"
            + "\n".join(
                "  "
                + json.dumps(key)
                + ("" if key in required else "?")
                + ": "
                + render(value)
                + ";"
                for key, value in schema.get("properties", {}).items()
            )
            + "\n}"
        )
    else:
        result = {
            "string": "string",
            "integer": "number",
            "number": "number",
            "boolean": "boolean",
        }.get(schema.get("type"), "unknown")
    return result + (" | null" if schema.get("nullable") else "")
names = sorted(k for k in schemas if k.startswith("Finance"))
target = root / "src/app/features/management/payroll/finance/reporting/finance.generated.ts"
target.write_text("// Generated from backend OpenAPI.\n\n" + "\n\n".join("export type " + name + " = " + render(schemas[name]) + ";" for name in names) + "\n")
subprocess.run(["node_modules/.bin/prettier", "--write", str(target)], cwd=root, check=True)
