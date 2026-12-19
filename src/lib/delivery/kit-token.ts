/**
 * The private code in a client delivery page's address (/kit/<code>). Long and
 * random so it can't be guessed; replacing it makes the old address stop working.
 */

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export const KIT_TOKEN_LENGTH = 24;

export function newKitToken(): string {
  // 256 is not a multiple of the alphabet size: drop the top values so every character is equally likely.
  const limit = 256 - (256 % ALPHABET.length);
  let token = "";
  while (token.length < KIT_TOKEN_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(KIT_TOKEN_LENGTH * 2))) {
      if (byte < limit && token.length < KIT_TOKEN_LENGTH) token += ALPHABET[byte % ALPHABET.length];
    }
  }
  return token;
}

export function isKitToken(value: string): boolean {
  return /^[A-Za-z0-9]{20,64}$/.test(value);
}
