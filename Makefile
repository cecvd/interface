.PHONY: ensure-dist build dev run test test-web test-go

# Creates a minimal dist/index.html only when missing so gopls and go build
# succeed on a fresh clone before npm run build overwrites dist/.
ensure-dist:
	@if [ ! -f dist/index.html ]; then \
		mkdir -p dist; \
		printf '<!DOCTYPE html><html><head><title>Edge node status</title></head><body>Run npm run build to generate the dashboard bundle.</body></html>\n' > dist/index.html; \
	fi

build:
	npm run build
	go build -o interface .

dev:
	npm run dev

run: build
	./interface

test-web:
	npm test

test-go: ensure-dist
	go vet ./...
	go test -race -v ./...

test: test-web test-go
