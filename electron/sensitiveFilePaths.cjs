// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
const SENSITIVE_FILE_NAMES = new Set([
  '.npmrc',
  '.netrc',
  '.pypirc',
  'credentials',
  'credentials.json',
  'firebase-adminsdk.json',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
  'id_rsa',
  'service-account.json',
  'serviceaccount.json',
]);

const SENSITIVE_DIRECTORIES = new Set([
  '.aws',
  '.azure',
  '.kube',
  '.ssh',
  'credentials',
  'secrets',
]);

const SENSITIVE_FILE_EXTENSIONS = /\.(?:pem|key|p12|pfx|jks|keystore|kdbx|ppk|mobileprovision)$/i;

function isSensitiveFilePath(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return false;

  const segments = filePath.replace(/\\/g, '/').split('/').filter(Boolean);
  const lowerSegments = segments.map((segment) => segment.toLowerCase());
  const fileName = lowerSegments[lowerSegments.length - 1] ?? '';

  if (lowerSegments.some((segment) => SENSITIVE_DIRECTORIES.has(segment))) {
    return true;
  }
  if (lowerSegments.some((segment, index) => segment === '.config' && lowerSegments[index + 1] === 'gcloud')) {
    return true;
  }

  return (
    /^\.env(?:\..*)?$/i.test(fileName) ||
    SENSITIVE_FILE_NAMES.has(fileName) ||
    /^(?:credentials?|secrets?)(?:[-_.].*)?$/i.test(fileName) ||
    /^(?:service[-_.]?account|firebase-adminsdk)(?:[-_.].*)?\.json$/i.test(fileName) ||
    SENSITIVE_FILE_EXTENSIONS.test(fileName)
  );
}

module.exports = { isSensitiveFilePath };
