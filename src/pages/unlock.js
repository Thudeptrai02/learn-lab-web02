export const prerender = false;

export async function GET() {
  return new Response('OK', { status: 200 });
}

export async function POST() {
  return new Response('OK', { status: 200 });
}
