// Every /api/* request is handled in Go (Next.js experimental.goRoutes).
// One catch-all route means one Go process, so the download queue, the live
// progress stream and the MCP server all share the same state.
package route

import (
	"net/http"

	"github.com/niyamvora/linkdownloader/src/server"
)

func GET(w http.ResponseWriter, r *http.Request)    { server.Handler().ServeHTTP(w, r) }
func POST(w http.ResponseWriter, r *http.Request)   { server.Handler().ServeHTTP(w, r) }
func DELETE(w http.ResponseWriter, r *http.Request) { server.Handler().ServeHTTP(w, r) }
