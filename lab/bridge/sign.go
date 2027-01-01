package main

// Signing: the bridge signs the exact bytes it sends, and Sentinel (sentinel/src/ingest/bridge.ts) checks them
// the same way. Both follow one rule, tested against the same examples in testdata/signing.json:
//
//	message   = "v1" "\n" timestamp "\n" id "\n" body
//	signature = "v1=" + lower-case hex of HMAC-SHA256(key, message)
//
// In TypeScript terms: crypto.subtle.sign("HMAC", key, message), then the bytes as hex.

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
)

func signMessage(timestamp, id string, body []byte) []byte {
	head := "v1\n" + timestamp + "\n" + id + "\n"
	msg := make([]byte, 0, len(head)+len(body))
	msg = append(msg, head...)
	return append(msg, body...)
}

// Sign returns the value of the X-Bridge-Signature header.
func Sign(key []byte, timestamp, id string, body []byte) string {
	mac := hmac.New(sha256.New, key)
	mac.Write(signMessage(timestamp, id, body)) // a hash's Write never returns an error
	return "v1=" + hex.EncodeToString(mac.Sum(nil))
}
