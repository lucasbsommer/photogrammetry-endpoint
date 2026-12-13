#!/usr/bin/env bash
set -euo pipefail

API_KEY="${RUNPOD_API_KEY:-$(cat ~/.runpod_api_key 2>/dev/null)}"
IMAGE="ghcr.io/lucasbsommer/photogrammetry-endpoint:latest"
ENDPOINT_NAME="photogrammetry-v2d"

if [ -z "$API_KEY" ]; then
  echo "Error: RUNPOD_API_KEY not set and ~/.runpod_api_key not found"
  exit 1
fi

echo "Creating RunPod serverless endpoint: $ENDPOINT_NAME"
echo "Image: $IMAGE"

RESPONSE=$(curl -s https://api.runpod.io/graphql \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{
    \"query\": \"mutation { saveEndpoint(input: { name: \\\"$ENDPOINT_NAME\\\", templateId: null, dockerImage: \\\"$IMAGE\\\", gpuIds: \\\"AMPERE_24\\\", idleTimeout: 300, scalerType: \\\"QUEUE_DELAY\\\", scalerValue: 1, workersMin: 0, workersMax: 1, env: [] }) { id name gpuIds dockerArgs templateId } }\"
  }")

echo "$RESPONSE" | python3 -m json.tool
echo ""
echo "Endpoint created. Use the ID above to send requests."
