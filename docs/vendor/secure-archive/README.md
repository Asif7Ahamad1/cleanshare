# AES ZIP vendor inventory

Pinned `@zip.js/zip.js` **2.29.0**, its self-contained ESM native browser bundle `index-native.min.js`, copied byte-for-byte to `public/assets/secure-archive/vendor/zip-native.min.mjs` (only the extension is changed). BSD-3-Clause license included. Registry tarball SHA-512 integrity from npm metadata verified before extraction:

`sha512-RAgCRMFlqMW7punSG6UsDxlBQePfIlFR6dKLyVUS/TsLT0cO15Zjhl2HRL4g6Ca/580/QCGB4S5mvEsrVX+KHg==`

The exact-package lock and npm audit report are included (zero known vulnerabilities at the audit moment, not proof of security). No dependency installation for customers. Native bundle configured without library workers, compression disabled (stored original entries), no external WASM/fetch. The app uses a dedicated local module worker and Web Crypto. The vendored source requires `crypto.getRandomValues` for AES salts and throws if unavailable. ZipCrypto is explicitly disabled, AES strength explicitly set to 3 (256-bit), and every generated local and central record must be AE-2 method 99, AES strength 3 with underlying method 0, CRC 0 and encrypted flag. Independent verification reads each entry with the password, compares SHA-256 to the local original and rejects an incorrect password. Python pyzipper 0.3.6 integration test independently verifies all encryption markers and decrypted bytes. Test-only dependencies are not distributed or needed by customers.

Upstream: https://github.com/gildas-lormeau/zip.js ; https://registry.npmjs.org/@zip.js/zip.js/-/zip.js-2.29.0.tgz ; https://www.winzip.com/en/support/aes-encryption/ .
