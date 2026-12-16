import { requireAdminSession } from "@/app/lib/auth-guards";
import { NextRequest, NextResponse } from 'next/server';
import { blobStorageService } from '@/lib/blob-storage';
import { CircleUpgradeStatus } from '@/types/circle-upgrade';

// Admin: all Circle upgrade requests (moved here from GET /api/circle-upgrade)
export async function GET(request: NextRequest) {
  const guard = await requireAdminSession(request);
  if (guard.error) return guard.error;

  try {
    // Dynamic import of Prisma client
    const { prisma } = await import('@/lib/prisma');
    
    const { searchParams } = new URL(request.url);
    const rawStatus = searchParams.get('status')?.toUpperCase();
    const VALID_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED']);
    const status = rawStatus && VALID_STATUSES.has(rawStatus) ? rawStatus as CircleUpgradeStatus : null;
    const page = Math.max(1, parseInt(searchParams.get('page') || '1'));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '10')));
    const offset = (page - 1) * limit;

    const where = status ? { status } : {};
    
    // Fetch requests with user information, registrations, and documents
    const requests = await prisma.circleUpgradeRequest.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            handle: true,
            avatar: true
          }
        },
        registrations: {
          include: {
            documents: {
              select: {
                id: true,
                documentUrl: true,
                documentType: true
              }
            }
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: limit
    });
    
    // Get total count for pagination
    const total = await prisma.circleUpgradeRequest.count({ where });
    
    const resolvedRequests = (requests as any[]).map(r => ({
      ...r,
      user: r.user ? { ...r.user, avatar: blobStorageService.resolveMediaUrl(r.user.avatar) } : r.user,
      registrations: (r.registrations ?? []).map((reg: any) => ({
        ...reg,
        documents: (reg.documents ?? []).map((doc: any) => ({
          ...doc,
          documentUrl: blobStorageService.resolveMediaUrl(doc.documentUrl),
        })),
      })),
    }));
    return NextResponse.json({
      success: true,
      data: resolvedRequests,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
    
  } catch (error) {
    console.error('Fetch circle upgrade requests error:', error);
    return NextResponse.json({
      success: false,
      message: 'Internal server error'
    }, { status: 500 });
  }
}
