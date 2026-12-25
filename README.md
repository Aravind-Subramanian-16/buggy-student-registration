# Student Registration System: QA practice build

This copy contains **intentional defects** for testing practice. Do not deploy it or enter real data.

## Run the tests
    npm ci
    npx playwright install --with-deps chromium
    docker run -d --name campus-test-mongo -p 127.0.0.1:27017:27017 mongo:8.0   # or: docker start campus-test-mongo
    TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npx playwright test --project=chromium
    npx playwright show-report --host 0.0.0.0 --port 9324

## Defect log
| ID | Module | Steps | Expected | Actual | Severity |
|----|--------|-------|----------|--------|----------|
