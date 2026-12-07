import { toDataSuffix } from "@celo/attribution-tags";
import { concat } from "viem";

/**
 * ERC-8021 attribution suffix.
 *
 * Every transaction Kobara sends goes through here. The suffix is appended to
 * calldata; the EVM discards trailing bytes, so it never changes execution.
 * Without it, a transaction can never be credited back to this entry later.
 */
export function tagFor(code) {
  if (!code) throw new Error("ATTRIBUTION_TAG missing: get it from your entry page");
  return toDataSuffix(code);
}

/** concat encoded calldata with the attribution suffix */
export function withTag(calldata, code) {
  return concat([calldata, tagFor(code)]);
}
