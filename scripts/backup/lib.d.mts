export declare const MAGIC: Buffer;
export declare const DEFAULT_KEY_FILE: string;
export declare function keyFilePath(): string;
export declare function loadKey(opts?: { create?: boolean }): Buffer;
export declare function sha256File(path: string): Promise<string>;
export declare function encryptFile(src: string, dest: string, key: Buffer): Promise<void>;
export declare function decryptFile(src: string, dest: string, key: Buffer): Promise<void>;
export declare function runName(date?: Date): string;
export declare function parseRunName(name: string): Date | null;
export declare function selectForDeletion(
  names: string[],
  opts?: { daily?: number; weekly?: number; monthly?: number },
): string[];
