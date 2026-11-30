import "server-only";

// Preserve the web boundary while sharing the Node implementation with the CLI.
export { hashPassword, verifyPassword, needsRehash } from "./password-crypto";
