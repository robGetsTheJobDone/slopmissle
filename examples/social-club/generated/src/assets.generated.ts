// Generated filesystem asset runtime. Do not edit.
import { join } from "node:path";
import { createLocalBlobAdapter } from "@slopmissle/blob-local";
import { createAssetRuntime, type AssetManifest } from "@slopmissle/runtime";
const manifest = {
  "definitions": [
    {
      "id": "asset.commons.receipt-photo",
      "name": "ReceiptPhoto",
      "kind": "asset",
      "content": "image",
      "mediaTypes": [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/heic"
      ],
      "maximumBytes": 15728640,
      "access": "owner",
      "ownership": "uploader",
      "scan": "optional",
      "retention": {
        "kind": "permanent"
      }
    }
  ],
  "stores": [
    {
      "id": "blob-store.commons.receipts",
      "name": "ReceiptStore",
      "kind": "blobStore",
      "encryption": "managed",
      "versioning": "disabled",
      "transfer": "proxy",
      "capabilities": [
        "checksums",
        "encryption"
      ]
    }
  ],
  "bindings": [
    {
      "storeId": "blob-store.commons.receipts",
      "assetId": "asset.commons.receipt-photo"
    }
  ]
} as AssetManifest;
export async function createGeneratedAssetRuntime(directory: string) {
  const rootDirectory = process.env["RECEIPTS_DIR"] || join(directory, ".assets");
  const storage = await createLocalBlobAdapter({ rootDirectory, hostCapabilities: ["checksums","encryption"] });
  return createAssetRuntime(manifest, storage);
}
