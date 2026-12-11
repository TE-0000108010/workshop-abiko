// Package web はフロントエンドの静的ファイルをバイナリに埋め込んで提供する。
package web

import (
	"embed"
	"io/fs"
)

//go:embed static
var embedded embed.FS

// Static は static ディレクトリをルートとした静的ファイルの FS を返す。
func Static() fs.FS {
	sub, err := fs.Sub(embedded, "static")
	if err != nil {
		// "static" は埋め込み済みのため、ここに到達するのはビルド構成の誤りのみ
		panic(err)
	}
	return sub
}
