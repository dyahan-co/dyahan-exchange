.PHONY: install lint test e2e run stop

install:
	npm ci

lint:
	npm run lint && npm run format:check

test:
	npm run test:coverage

e2e:
	npm run test:e2e

run:
	docker compose -f compose.local.yml up --build -d

stop:
	docker compose -f compose.local.yml down
