export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Filename, Authorization',
};

export function corsResponse() {
  return new Response(null, { headers: corsHeaders });
}
