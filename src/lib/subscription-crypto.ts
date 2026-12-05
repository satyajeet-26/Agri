import { createHmac, timingSafeEqual } from "crypto";

export function verifyHmacSignature(
  message: string,
  signature: string,
  secret: string
): boolean {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(message).digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function constantTimeStringEqual(left: string, right: string): boolean {
  const leftDigest = createHmac("sha256", "constant-time-comparison").update(left).digest();
  const rightDigest = createHmac("sha256", "constant-time-comparison").update(right).digest();
  return left.length === right.length && timingSafeEqual(leftDigest, rightDigest);
}
