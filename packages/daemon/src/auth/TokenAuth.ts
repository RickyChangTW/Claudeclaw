export function verifyAuthHeader(header: string | undefined, expected: string): boolean {
  if (!header) return false;
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return false;
  return constantTimeEquals(token, expected);
}

export function verifyTokenQuery(token: string | undefined, expected: string): boolean {
  if (!token) return false;
  return constantTimeEquals(token, expected);
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}
