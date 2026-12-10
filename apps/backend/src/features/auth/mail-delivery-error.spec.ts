import assert from "node:assert/strict";
import { test } from "node:test";
import { mailDeliveryError } from "./mail-delivery-error";

void test("logs only a known mail error code and a numeric SMTP failure status", () => {
  assert.equal(
    mailDeliveryError({
      code: "EENVELOPE",
      responseCode: 550,
      response: "550 rejected mailbox@webtest.example",
      message: "private diagnostic details",
    }),
    "code=EENVELOPE smtpStatus=550",
  );
  assert.equal(
    mailDeliveryError({ code: "mailbox@webtest.example", responseCode: "535" }),
    "code=UNKNOWN",
  );
  assert.equal(mailDeliveryError(null), "code=UNKNOWN");
});
