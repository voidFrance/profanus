/**
 * Tipos mínimos de ipaddr.js@1.9.1 (o pacote não publica tipos e o
 * @types/ipaddr.js não existe no registry). Só o que usamos: parse, range e
 * a conversão de IPv4 mapeado. Declarar o mínimo é melhor que `any`.
 */
declare module 'ipaddr.js' {
  export interface IPv4 {
    kind(): 'ipv4';
    range(): string;
    octets: number[];
  }
  export interface IPv6 {
    kind(): 'ipv6';
    range(): string;
    isIPv4MappedAddress(): boolean;
    toIPv4Address(): IPv4;
  }
  export type Address = IPv4 | IPv6;
  export function parse(input: string): Address;
  const ipaddr: { parse: typeof parse };
  export default ipaddr;
}
