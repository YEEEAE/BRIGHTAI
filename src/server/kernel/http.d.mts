// Type declarations for the kernel HTTP adapter. The implementation stays in
// http.mjs; these declarations give route modules a checked boundary instead of
// an implicit `any` callback.
export interface KernelIdentity {
  userId: string;
  issuedAt?: number;
  sso?: unknown;
}

export type KernelBody = any;
export type KernelWorkspace = string | null;

export type KernelWork = (
  identity: KernelIdentity,
  workspace: KernelWorkspace,
  body: KernelBody,
  request: Request,
) => unknown | Promise<unknown>;

export function kernelHandler(
  work: KernelWork,
  write?: boolean,
): (context: { request: Request; params?: Record<string, string | undefined> }) => Promise<Response>;

export const headers: Record<string, string>;
export function exact(body: Record<string, unknown>, keys: string[]): void;
export function uuid(value: unknown): string;
