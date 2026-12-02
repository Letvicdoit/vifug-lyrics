/**
 * Object storage is not used on the tablet (there is no bucket and no
 * upload target), so the AWS SDK is replaced by inert stand-ins. The API only
 * reaches for them after `s3Configured()` is true, which it never is here.
 */
export class S3Client {
  constructor(..._a: unknown[]) {}
  async send(): Promise<never> {
    throw new Error("Object storage is not available on this device");
  }
}
export class PutObjectCommand { constructor(public input?: unknown) {} }
export class GetObjectCommand { constructor(public input?: unknown) {} }
export class DeleteObjectCommand { constructor(public input?: unknown) {} }
export async function getSignedUrl(): Promise<string> {
  throw new Error("Object storage is not available on this device");
}
