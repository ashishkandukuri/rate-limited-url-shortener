const BASE62_CHARACTERS =
  '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

const BASE = 62n;

/**
 * Converts a non-negative BigInt into a Base62 string.
 */
export function encodeBase62(value: bigint): string {
  if (value < 0n) {
    throw new Error('Base62 cannot encode negative numbers');
  }

  if (value === 0n) {
    return '0';
  }

  let number = value;
  let result = '';

  while (number > 0n) {
    const remainder = Number(number % BASE);

    result = BASE62_CHARACTERS[remainder] + result;

    number = number / BASE;
  }

  return result;
}

/**
 * Converts a Base62 string back into a BigInt.
 */
export function decodeBase62(value: string): bigint {
  if (value.length === 0) {
    throw new Error('Base62 input cannot be empty');
  }

  let result = 0n;

  for (const character of value) {
    const digit = BASE62_CHARACTERS.indexOf(character);

    if (digit === -1) {
      throw new Error(`Invalid Base62 character: ${character}`);
    }

    result = result * BASE + BigInt(digit);
  }

  return result;
}
