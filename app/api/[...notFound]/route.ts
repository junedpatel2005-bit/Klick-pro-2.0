import { NextResponse } from "next/server";

function apiNotFound() {
  return NextResponse.json({ error: "API endpoint not found." }, { status: 404 });
}

export async function GET() {
  return apiNotFound();
}

export async function POST() {
  return apiNotFound();
}

export async function PUT() {
  return apiNotFound();
}

export async function PATCH() {
  return apiNotFound();
}

export async function DELETE() {
  return apiNotFound();
}

export async function OPTIONS() {
  return apiNotFound();
}

export async function HEAD() {
  return new NextResponse(null, { status: 404 });
}
