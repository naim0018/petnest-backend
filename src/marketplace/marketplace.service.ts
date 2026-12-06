import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ListingStatus } from 'prisma/generated/prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class MarketplaceService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview() {
    const [livePetsCount, foodCount, accessoriesCount, booksCount, medicineCount] =
      await Promise.all([
        this.prisma.livePetListing.count(),
        this.prisma.petFoodListing.count(),
        this.prisma.petAccessoryListing.count(),
        this.prisma.petBookListing.count(),
        this.prisma.petMedicineListing.count(),
      ]);

    const [recentPets, recentFood, recentAccessories] = await Promise.all([
      this.prisma.livePetListing.findMany({
        take: 3,
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, price: true, salePrice: true, buyingPrice: true, status: true, coverImage: true, createdAt: true },
      }),
      this.prisma.petFoodListing.findMany({
        take: 3,
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, price: true, salePrice: true, buyingPrice: true, status: true, coverImage: true, createdAt: true },
      }),
      this.prisma.petAccessoryListing.findMany({
        take: 3,
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, price: true, salePrice: true, buyingPrice: true, status: true, coverImage: true, createdAt: true },
      }),
    ]);

    // Financial & Inventory Valuation across all active inventory
    const [allPets, allFood, allAccessories, allBooks, allMedicine] = await Promise.all([
      this.prisma.livePetListing.findMany({
        where: { status: ListingStatus.ACTIVE },
        select: { price: true, salePrice: true, buyingPrice: true, quantity: true },
      }),
      this.prisma.petFoodListing.findMany({
        where: { status: ListingStatus.ACTIVE },
        select: { price: true, salePrice: true, buyingPrice: true, stockQuantity: true },
      }),
      this.prisma.petAccessoryListing.findMany({
        where: { status: ListingStatus.ACTIVE },
        select: { price: true, salePrice: true, buyingPrice: true, stockQuantity: true },
      }),
      this.prisma.petBookListing.findMany({
        where: { status: ListingStatus.ACTIVE },
        select: { price: true, salePrice: true, buyingPrice: true, stockQuantity: true },
      }),
      this.prisma.petMedicineListing.findMany({
        where: { status: ListingStatus.ACTIVE },
        select: { price: true, salePrice: true, buyingPrice: true, stockQuantity: true },
      }),
    ]);

    let totalCostValuation = 0;
    let totalRetailValuation = 0;

    const accumulate = (items: any[], qtyKey: string) => {
      for (const item of items) {
        const qty = item[qtyKey] || 1;
        const retail = Number(item.salePrice ?? item.price ?? 0);
        const cost = Number(item.buyingPrice ?? 0);
        totalRetailValuation += retail * qty;
        totalCostValuation += cost * qty;
      }
    };

    accumulate(allPets, 'quantity');
    accumulate(allFood, 'stockQuantity');
    accumulate(allAccessories, 'stockQuantity');
    accumulate(allBooks, 'stockQuantity');
    accumulate(allMedicine, 'stockQuantity');

    const estimatedGrossProfit = totalRetailValuation - totalCostValuation;
    const avgMarginPercent =
      totalRetailValuation > 0
        ? Math.round((estimatedGrossProfit / totalRetailValuation) * 100 * 10) / 10
        : 0;

    return {
      counts: {
        total: livePetsCount + foodCount + accessoriesCount + booksCount + medicineCount,
        livePets: livePetsCount,
        food: foodCount,
        accessories: accessoriesCount,
        books: booksCount,
        medicine: medicineCount,
      },
      valuation: {
        totalCostValuation: Math.round(totalCostValuation * 100) / 100,
        totalRetailValuation: Math.round(totalRetailValuation * 100) / 100,
        estimatedGrossProfit: Math.round(estimatedGrossProfit * 100) / 100,
        avgMarginPercent,
      },
      recent: [
        ...recentPets.map((p) => ({ ...p, domain: 'LIVE_PET' })),
        ...recentFood.map((f) => ({ ...f, domain: 'PET_FOOD' })),
        ...recentAccessories.map((a) => ({ ...a, domain: 'GEAR_ACCESSORIES' })),
      ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    };
  }

  async updateStatus(
    type: string,
    id: string,
    status: ListingStatus,
    rejectionReason?: string,
  ) {
    const data: { status: ListingStatus; rejectionReason?: string | null } = {
      status,
    };
    if (status === ListingStatus.REJECTED) {
      data.rejectionReason = rejectionReason?.trim() || null;
    } else if (
      status === ListingStatus.ACTIVE ||
      status === ListingStatus.RESUBMITTED
    ) {
      data.rejectionReason = null;
    }

    switch (type.toLowerCase()) {
      case 'pets':
      case 'live-pets':
        return this.prisma.livePetListing.update({ where: { id }, data });
      case 'food':
      case 'pet-food':
        return this.prisma.petFoodListing.update({ where: { id }, data });
      case 'accessories':
        return this.prisma.petAccessoryListing.update({ where: { id }, data });
      case 'books':
        return this.prisma.petBookListing.update({ where: { id }, data });
      case 'medicine':
        return this.prisma.petMedicineListing.update({ where: { id }, data });
      default:
        throw new BadRequestException(`Unknown marketplace domain: ${type}`);
    }
  }

  async getAdminListingById(type: string, id: string) {
    let item: any = null;
    let domain = type.toUpperCase();

    switch (type.toLowerCase()) {
      case 'pets':
      case 'live-pets':
      case 'live_pet':
        domain = 'LIVE_PET';
        item = await this.prisma.livePetListing.findUnique({
          where: { id },
          include: { species: true, breed: true },
        });
        break;
      case 'food':
      case 'pet-food':
      case 'pet_food':
        domain = 'PET_FOOD';
        item = await this.prisma.petFoodListing.findUnique({
          where: { id },
          include: { targetSpecies: true },
        });
        break;
      case 'accessories':
      case 'accessory':
        domain = 'ACCESSORY';
        item = await this.prisma.petAccessoryListing.findUnique({
          where: { id },
          include: { targetSpecies: true },
        });
        break;
      case 'books':
      case 'book':
        domain = 'BOOK';
        item = await this.prisma.petBookListing.findUnique({ where: { id } });
        break;
      case 'medicine':
        domain = 'MEDICINE';
        item = await this.prisma.petMedicineListing.findUnique({ where: { id } });
        break;
      default:
        throw new BadRequestException(`Unknown marketplace domain: ${type}`);
    }

    if (!item) {
      throw new NotFoundException('Listing not found');
    }

    return { ...item, domain };
  }

  async getListingStats() {
    const overview = await this.getOverview();
    return {
      totalActiveListings: overview.counts.total,
      counts: overview.counts,
      inventoryCostValuation: overview.valuation.totalCostValuation,
      totalRetailValuation: overview.valuation.totalRetailValuation,
      estimatedGrossProfit: overview.valuation.estimatedGrossProfit,
      averageGrossMargin: overview.valuation.avgMarginPercent,
    };
  }

  async getAdminListings(params: {
    domain?: string;
    search?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const safePage = Math.max(1, Number(params.page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(params.limit) || 10));
    const domain = (params.domain || 'ALL').toUpperCase();
    const search = params.search?.trim();
    const statuses = params.status
      ? params.status
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      : [];

    const searchFilter = {
      ...(statuses.length === 1
        ? { status: statuses[0] as any }
        : statuses.length > 1
        ? { status: { in: statuses as any } }
        : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' as const } },
              { storeName: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const commonSelect = {
      id: true,
      title: true,
      price: true,
      salePrice: true,
      buyingPrice: true,
      status: true,
      isFeatured: true,
      storeName: true,
      thumbnailImage: true,
      createdAt: true,
    };

    const [pets, food, accessories, books, medicine] = await Promise.all([
      domain === 'ALL' || domain === 'LIVE_PET'
        ? this.prisma.livePetListing.findMany({
            where: searchFilter,
            select: { ...commonSelect, quantity: true },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      domain === 'ALL' || domain === 'PET_FOOD'
        ? this.prisma.petFoodListing.findMany({
            where: searchFilter,
            select: { ...commonSelect, stockQuantity: true },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      domain === 'ALL' || domain === 'GEAR_ACCESSORIES'
        ? this.prisma.petAccessoryListing.findMany({
            where: searchFilter,
            select: { ...commonSelect, stockQuantity: true },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      domain === 'ALL' || domain === 'BOOKS'
        ? this.prisma.petBookListing.findMany({
            where: searchFilter,
            select: { ...commonSelect, stockQuantity: true },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      domain === 'ALL' || domain === 'MEDICINE'
        ? this.prisma.petMedicineListing.findMany({
            where: searchFilter,
            select: { ...commonSelect, stockQuantity: true },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    const unified = [
      ...pets.map((p: any) => ({
        ...p,
        price: Number(p.price),
        salePrice: p.salePrice != null ? Number(p.salePrice) : undefined,
        buyingPrice: p.buyingPrice != null ? Number(p.buyingPrice) : undefined,
        stock: p.quantity ?? 1,
        domain: 'LIVE_PET',
        categoryLabel: 'Live Pets',
      })),
      ...food.map((f: any) => ({
        ...f,
        price: Number(f.price),
        salePrice: f.salePrice != null ? Number(f.salePrice) : undefined,
        buyingPrice: f.buyingPrice != null ? Number(f.buyingPrice) : undefined,
        stock: f.stockQuantity ?? 0,
        domain: 'PET_FOOD',
        categoryLabel: 'Pet Food',
      })),
      ...accessories.map((a: any) => ({
        ...a,
        price: Number(a.price),
        salePrice: a.salePrice != null ? Number(a.salePrice) : undefined,
        buyingPrice: a.buyingPrice != null ? Number(a.buyingPrice) : undefined,
        stock: a.stockQuantity ?? 0,
        domain: 'GEAR_ACCESSORIES',
        categoryLabel: 'Accessories',
      })),
      ...books.map((b: any) => ({
        ...b,
        price: Number(b.price),
        salePrice: b.salePrice != null ? Number(b.salePrice) : undefined,
        buyingPrice: b.buyingPrice != null ? Number(b.buyingPrice) : undefined,
        stock: b.stockQuantity ?? 0,
        domain: 'BOOKS',
        categoryLabel: 'Books & Media',
      })),
      ...medicine.map((m: any) => ({
        ...m,
        price: Number(m.price),
        salePrice: m.salePrice != null ? Number(m.salePrice) : undefined,
        buyingPrice: m.buyingPrice != null ? Number(m.buyingPrice) : undefined,
        stock: m.stockQuantity ?? 0,
        domain: 'MEDICINE',
        categoryLabel: 'Medicine',
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const total = unified.length;
    const start = (safePage - 1) * safeLimit;
    const items = unified.slice(start, start + safeLimit);

    return {
      items,
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
        hasNextPage: safePage * safeLimit < total,
        hasPrevPage: safePage > 1,
      },
    };
  }

  async getPublicListings(params: {
    domain?: string;
    species?: string;
    breed?: string;
    location?: string;
    minPrice?: number;
    maxPrice?: number;
    search?: string;
    sortBy?: string;
    page?: number;
    limit?: number;
  }) {
    const safePage = Math.max(1, Number(params.page) || 1);
    const safeLimit = Math.min(50, Math.max(1, Number(params.limit) || 9));
    const domain = (params.domain || 'ALL').toUpperCase();
    const search = params.search?.trim();
    const minPrice = params.minPrice != null && params.minPrice !== ('' as any) ? Number(params.minPrice) : undefined;
    const maxPrice = params.maxPrice != null && params.maxPrice !== ('' as any) ? Number(params.maxPrice) : undefined;

    // Resolve species / breed slug or ID once if provided
    let resolvedSpeciesId: string | undefined;
    if (params.species && params.species !== 'all') {
      const sp = await this.prisma.petSpecies.findFirst({
        where: { OR: [{ id: params.species }, { slug: params.species.toLowerCase() }] },
        select: { id: true },
      });
      resolvedSpeciesId = sp?.id || params.species;
    }

    let resolvedBreedId: string | undefined;
    if (params.breed && params.breed !== 'all') {
      const br = await this.prisma.petBreed.findFirst({
        where: { OR: [{ id: params.breed }, { slug: params.breed.toLowerCase() }] },
        select: { id: true },
      });
      resolvedBreedId = br?.id || params.breed;
    }

    const baseWhere: any = { status: ListingStatus.ACTIVE };
    if (search) {
      baseWhere.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { storeName: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (minPrice !== undefined || maxPrice !== undefined) {
      baseWhere.price = {};
      if (minPrice !== undefined && !Number.isNaN(minPrice)) baseWhere.price.gte = minPrice;
      if (maxPrice !== undefined && !Number.isNaN(maxPrice)) baseWhere.price.lte = maxPrice;
    }

    const petWhere: any = { ...baseWhere };
    if (resolvedSpeciesId) petWhere.speciesId = resolvedSpeciesId;
    if (resolvedBreedId) petWhere.breedId = resolvedBreedId;

    const commonSelect = {
      id: true,
      title: true,
      description: true,
      price: true,
      salePrice: true,
      isFeatured: true,
      storeName: true,
      thumbnailImage: true,
      createdAt: true,
    };

    const [pets, food, accessories, books, medicine] = await Promise.all([
      domain === 'ALL' || domain === 'LIVE_PET'
        ? this.prisma.livePetListing.findMany({
            where: petWhere,
            select: {
              ...commonSelect,
              quantity: true,
              species: { select: { id: true, name: true, slug: true } },
              breed: { select: { id: true, name: true, slug: true } },
            },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      domain === 'ALL' || domain === 'PET_FOOD'
        ? this.prisma.petFoodListing.findMany({
            where: baseWhere,
            select: { ...commonSelect, stockQuantity: true },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      domain === 'ALL' || domain === 'GEAR_ACCESSORIES'
        ? this.prisma.petAccessoryListing.findMany({
            where: baseWhere,
            select: { ...commonSelect, stockQuantity: true },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      domain === 'ALL' || domain === 'BOOKS'
        ? this.prisma.petBookListing.findMany({
            where: baseWhere,
            select: { ...commonSelect, stockQuantity: true },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      domain === 'ALL' || domain === 'MEDICINE'
        ? this.prisma.petMedicineListing.findMany({
            where: baseWhere,
            select: { ...commonSelect, stockQuantity: true },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    const formatItem = (item: any, domainKey: string, categoryLabel: string, stock: number) => {
      const price = Number(item.price || 0);
      const salePrice = item.salePrice != null ? Number(item.salePrice) : undefined;
      return {
        id: item.id,
        title: item.title,
        description: item.description || '',
        price: salePrice && salePrice < price ? salePrice : price,
        originalPrice: salePrice && salePrice < price ? price : undefined,
        stock,
        inStock: stock > 0,
        isFeatured: Boolean(item.isFeatured),
        storeName: item.storeName || 'PetNest Official Direct',
        thumbnailImage: item.thumbnailImage || '/CareGuideCard/budgie-faq-mascot.png',
        domain: domainKey,
        category: categoryLabel,
        species: item.species || null,
        breed: item.breed || null,
        location: 'Dhaka, Bangladesh',
        createdAt: item.createdAt,
      };
    };

    const unified = [
      ...pets.map((p: any) => formatItem(p, 'LIVE_PET', 'Live Pet', p.quantity ?? 1)),
      ...food.map((f: any) => formatItem(f, 'PET_FOOD', 'Pet Food', f.stockQuantity ?? 0)),
      ...accessories.map((a: any) => formatItem(a, 'GEAR_ACCESSORIES', 'Accessories', a.stockQuantity ?? 0)),
      ...books.map((b: any) => formatItem(b, 'BOOKS', 'Books & Media', b.stockQuantity ?? 0)),
      ...medicine.map((m: any) => formatItem(m, 'MEDICINE', 'Medicine & Health', m.stockQuantity ?? 0)),
    ];

    if (params.sortBy === 'price_asc') {
      unified.sort((a, b) => a.price - b.price);
    } else if (params.sortBy === 'price_desc') {
      unified.sort((a, b) => b.price - a.price);
    } else {
      unified.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    const total = unified.length;
    const start = (safePage - 1) * safeLimit;
    const items = unified.slice(start, start + safeLimit);

    return {
      items,
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
        hasNextPage: safePage * safeLimit < total,
        hasPrevPage: safePage > 1,
      },
    };
  }

  async getPublicListingById(id: string, domain?: string) {
    const target = (domain || 'ALL').toUpperCase();
    const lookups: Array<Promise<any>> = [];

    if (target === 'ALL' || target === 'LIVE_PET') {
      lookups.push(
        this.prisma.livePetListing
          .findFirst({
            where: { id, status: ListingStatus.ACTIVE },
            include: { species: true, breed: true },
          })
          .then((r) => (r ? { ...r, domain: 'LIVE_PET', category: 'Live Pet', stock: r.quantity ?? 1 } : null)),
      );
    }
    if (target === 'ALL' || target === 'PET_FOOD') {
      lookups.push(
        this.prisma.petFoodListing
          .findFirst({ where: { id, status: ListingStatus.ACTIVE } })
          .then((r) => (r ? { ...r, domain: 'PET_FOOD', category: 'Pet Food', stock: r.stockQuantity ?? 0 } : null)),
      );
    }
    if (target === 'ALL' || target === 'GEAR_ACCESSORIES') {
      lookups.push(
        this.prisma.petAccessoryListing
          .findFirst({ where: { id, status: ListingStatus.ACTIVE } })
          .then((r) => (r ? { ...r, domain: 'GEAR_ACCESSORIES', category: 'Accessories', stock: r.stockQuantity ?? 0 } : null)),
      );
    }
    if (target === 'ALL' || target === 'BOOKS') {
      lookups.push(
        this.prisma.petBookListing
          .findFirst({ where: { id, status: ListingStatus.ACTIVE } })
          .then((r) => (r ? { ...r, domain: 'BOOKS', category: 'Books & Media', stock: r.stockQuantity ?? 0 } : null)),
      );
    }
    if (target === 'ALL' || target === 'MEDICINE') {
      lookups.push(
        this.prisma.petMedicineListing
          .findFirst({ where: { id, status: ListingStatus.ACTIVE } })
          .then((r) => (r ? { ...r, domain: 'MEDICINE', category: 'Medicine & Health', stock: r.stockQuantity ?? 0 } : null)),
      );
    }

    const results = await Promise.all(lookups);
    const found = results.find(Boolean);
    if (!found) {
      throw new NotFoundException('Marketplace listing not found');
    }

    const price = Number(found.price || 0);
    const salePrice = found.salePrice != null ? Number(found.salePrice) : undefined;
    return {
      ...found,
      price: salePrice && salePrice < price ? salePrice : price,
      originalPrice: salePrice && salePrice < price ? price : undefined,
      inStock: (found.stock ?? 0) > 0,
      storeName: found.storeName || 'PetNest Official Direct',
      location: 'Dhaka, Bangladesh',
    };
  }
}
