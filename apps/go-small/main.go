// The smallest site: one static program, no shell, no system.
package main

import (
	"fmt"
	"log"
	"net/http"
	"os"
)

func main() {
	commit := os.Getenv("COMMIT")
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Commit", commit)
		w.Header().Set("Cache-Control", "no-store")
		fmt.Fprintf(w, "Go, commit %s, you asked %s over %s\n", commit, r.Host, r.Header.Get("X-Forwarded-Proto"))
	})
	log.Fatal(http.ListenAndServe("0.0.0.0:8080", nil))
}
