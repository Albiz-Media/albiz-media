import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// docs/qa-test-cases.md section 11, MED-004 ("Upload failure is recoverable" —
// simulated network failure mid-upload) — listed there as Manual/not automated.
// This covers that scenario (and adjacent Azure-availability failure modes) at
// the lib/blob-storage.ts level, since reproducing a real Azure network drop
// isn't possible against the live account the e2e suite's shared test
// accounts use.
//
// AzureBlobStorageService reads its config from env vars at MODULE load time
// (the file's module-level consts, captured once into the `blobStorageService`
// singleton), so a plain static import would freeze in whatever env vitest
// happened to start with. Each test instead stubs env vars and re-imports the
// module fresh via vi.resetModules(), constructing its own instance.

const { uploadData, createIfNotExists, getBlockBlobClient, getContainerClient, fromConnectionString } = vi.hoisted(() => {
  const uploadData = vi.fn();
  const createIfNotExists = vi.fn().mockResolvedValue(undefined);
  const getBlockBlobClient = vi.fn((blobName: string) => ({
    uploadData,
    url: `https://testacct.blob.core.windows.net/media/${blobName}`,
  }));
  const getContainerClient = vi.fn(() => ({ createIfNotExists, getBlockBlobClient }));
  const fromConnectionString = vi.fn(() => ({ getContainerClient }));
  return { uploadData, createIfNotExists, getBlockBlobClient, getContainerClient, fromConnectionString };
});

vi.mock("@azure/storage-blob", () => ({
  BlobServiceClient: { fromConnectionString },
  StorageSharedKeyCredential: vi.fn(),
  generateBlobSASQueryParameters: vi.fn(() => ({ toString: () => "sv=mock-sas-token" })),
  BlobSASPermissions: { parse: vi.fn(() => "r") },
}));

const VALID_CONN = "DefaultEndpointsProtocol=https;AccountName=testacct;AccountKey=dGVzdGtleQ==;EndpointSuffix=core.windows.net";

async function freshService() {
  vi.resetModules();
  const mod = await import("./blob-storage");
  return mod.AzureBlobStorageService;
}

beforeEach(() => {
  uploadData.mockReset();
  createIfNotExists.mockClear();
  getBlockBlobClient.mockClear();
  getContainerClient.mockClear();
  fromConnectionString.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("AzureBlobStorageService — upload failure handling (MED-004)", () => {
  it("retries a transient failure and succeeds before exhausting attempts", async () => {
    vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", VALID_CONN);
    vi.stubEnv("AZURE_UPLOAD_ATTEMPTS", "3");
    vi.stubEnv("AZURE_UPLOAD_BACKOFF_SECONDS", "0");
    const AzureBlobStorageService = await freshService();
    const svc = new AzureBlobStorageService();
    expect(svc.isAvailable).toBe(true);

    uploadData
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(undefined);

    const result = await svc.uploadFile(Buffer.from("x"), "users/1/messages/a.png", "image/png");
    expect(result.blobName).toBe("users/1/messages/a.png");
    expect(uploadData).toHaveBeenCalledTimes(2);
  });

  it("gives up after exhausting every retry attempt and throws a descriptive error", async () => {
    vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", VALID_CONN);
    vi.stubEnv("AZURE_UPLOAD_ATTEMPTS", "2");
    vi.stubEnv("AZURE_UPLOAD_BACKOFF_SECONDS", "0");
    const AzureBlobStorageService = await freshService();
    const svc = new AzureBlobStorageService();

    uploadData.mockRejectedValue(new Error("Azure is down"));

    await expect(
      svc.uploadFile(Buffer.from("x"), "users/1/messages/a.png", "image/png")
    ).rejects.toThrow(/Failed to upload after 2 attempts.*Azure is down/);
    expect(uploadData).toHaveBeenCalledTimes(2);
  });

  it("fails fast with no Azure calls when no connection string is configured", async () => {
    vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "");
    const AzureBlobStorageService = await freshService();
    const svc = new AzureBlobStorageService();

    expect(svc.isAvailable).toBe(false);
    await expect(
      svc.uploadFile(Buffer.from("x"), "a.png", "image/png")
    ).rejects.toThrow("Azure Blob Storage is not available");
    expect(uploadData).not.toHaveBeenCalled();
    expect(fromConnectionString).not.toHaveBeenCalled();
  });

  it("getFileUrl fails even though isAvailable is true, when the connection string has no AccountName/AccountKey", async () => {
    // A malformed-but-non-empty connection string still lets the constructor
    // build a BlobServiceClient (isAvailable only checks the client objects
    // exist), but getFileUrl needs the raw account name/key to sign a SAS
    // token and has its own, separate guard — so upload can "succeed" against
    // the mocked client while the app is still unable to render the file.
    vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "NotAValid=ConnectionString");
    const AzureBlobStorageService = await freshService();
    const svc = new AzureBlobStorageService();

    expect(svc.isAvailable).toBe(true);
    expect(() => svc.getFileUrl("a.png")).toThrow("Azure Blob Storage is not available");
  });
});
