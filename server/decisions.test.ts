import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_REQUEST_TEXT_LENGTH,
  isValidGeminiApiKey,
  validateEvaluateRequestInput,
  validateEvaluateScheduleInput,
} from "./decisions";

test("isValidGeminiApiKey rejects empty and placeholder keys", () => {
  assert.equal(isValidGeminiApiKey(undefined), false);
  assert.equal(isValidGeminiApiKey("   "), false);
  assert.equal(isValidGeminiApiKey("MY_GEMINI_API_KEY"), false);
  assert.equal(isValidGeminiApiKey("test-valid-key-123"), true);
});

test("validateEvaluateScheduleInput validates object summary and truncates long scopeLabel", () => {
  const invalid = validateEvaluateScheduleInput({ summary: "not-an-object" });
  assert.equal(invalid.ok, false);

  const invalidArray = validateEvaluateScheduleInput({ summary: [] });
  assert.equal(invalidArray.ok, false);

  const valid = validateEvaluateScheduleInput({
    scopeLabel: "A".repeat(400),
    summary: { cursos: [] },
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.scopeLabel.length, 200);
  }
});

test("validateEvaluateRequestInput rejects empty or overly long request text", () => {
  assert.equal(validateEvaluateRequestInput({ requestText: "   " }).ok, false);
  assert.equal(
    validateEvaluateRequestInput({
      requestText: "x".repeat(MAX_REQUEST_TEXT_LENGTH + 1),
    }).ok,
    false
  );

  const ok = validateEvaluateRequestInput({
    teacherName: "Prof. Andrea Huenchumil",
    teacherRole: "diferencial",
    requestText: "Solicito ajustar bloque del jueves.",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.teacherRole, "diferencial");
  }
});
