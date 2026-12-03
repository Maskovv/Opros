import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  registrationValues,
  registrationInput,
  type FormField,
} from "./events-input";

const fields: FormField[] = [
  { key: "name", label: "Имя", type: "text", required: true },
  { key: "email", label: "Почта", type: "email", required: false },
];

void test("requires explicit consent and a version for a public event registration", () => {
  const body = {
    values: { name: "Участник" },
    consent: true,
    consentVersion: "demo",
  };
  assert.equal(registrationInput.safeParse(body).success, true);
  assert.equal(
    registrationInput.safeParse({ ...body, consent: false }).success,
    false,
  );
  assert.equal(
    registrationInput.safeParse({ ...body, consentVersion: " " }).success,
    false,
  );
});

void test("validates current field keys, required values and typed responses", () => {
  assert.deepEqual(
    registrationValues(fields, { name: "  Участник  ", email: "" }),
    {
      values: { name: "Участник" },
    },
  );
  assert.deepEqual(registrationValues(fields, { email: "secret" }), {
    fields: {
      name: "Заполните поле.",
      email: "Введите корректную электронную почту.",
    },
  });
  assert.deepEqual(
    registrationValues(fields, { name: "Участник", deleted: "secret" }),
    {
      fields: {},
    },
  );
});
