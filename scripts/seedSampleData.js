require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const mongoose = require('mongoose');
const MongoConnection = require('../db/db');

const User = require('../models/user.model');
const Shopkeeper = require('../models/ShopKeeper/Shopkeeper');
const Shop = require('../models/ShopKeeper/Shop');
const ShopkeeperWallet = require('../models/ShopKeeper/ShopkeeperWallet');
const ShopkeeperKYC = require('../models/ShopKeeper/ShopkeeperKYC');
const ShopkeeperBankDetails = require('../models/ShopKeeper/ShopkeeperBankDetails');
const ShopAdvertisement = require('../models/ShopKeeper/ShopAdvertisement');

const DeliveryBoy = require('../models/DeliveryBoy/DeliveryBoy');
const DeliveryBoyWallet = require('../models/DeliveryBoy/DeliveryBoyWallet');
const DeliveryBoyKYC = require('../models/DeliveryBoy/DeliveryBoyKYC');
const DeliveryBoyLocation = require('../models/DeliveryBoy/DeliveryBoyLocation');

const CustomerAddress = require('../models/Customer/CustomerAddress');
const Category = require('../models/ProductCategory.model');
const Product = require('../models/Product.model');
const Coupon = require('../models/Customer/Coupon');

async function ensureUser({ fullname, email, phone, password, role, accountStatus, roleDetails }) {
  let user = await User.findOne({ email: email.toLowerCase() });
  if (user) return user;
  const hashedPassword = await User.hashPassword(password);
  user = await User.create({
    fullname,
    email: email.toLowerCase(),
    phone,
    password: hashedPassword,
    role,
    accountStatus,
    roleDetails
  });
  return user;
}

async function seed() {
  await MongoConnection();

  const superAdmin = await User.findOne({ role: 'superadmin' });

  // 1. Sample Customer
  const customerUser = await ensureUser({
    fullname: 'Rahul Patel',
    email: 'customer@grofast.com',
    phone: '9876501001',
    password: 'password123',
    role: 'user',
    accountStatus: 'active',
    roleDetails: { user: { userAddress: '150 Feet Ring Road, Rajkot, Gujarat' } }
  });

  const existingCustAddr = await CustomerAddress.findOne({ customerId: customerUser._id });
  if (!existingCustAddr) {
    await CustomerAddress.create({
      customerId: customerUser._id,
      addressType: 'home',
      addressLine1: '150 Feet Ring Road, Near Crystal Mall',
      addressLine2: 'Flat 402, Shantiniketan Residency',
      landmark: 'Crystal Mall',
      city: 'Rajkot',
      state: 'Gujarat',
      pincode: '360005',
      latitude: 21.8635,
      longitude: 70.5612,
      lan: 21.8635,
      lng: 70.5612,
      isDefault: true
    });
  }

  // 2. Sample Approved Shopkeepers + Shops
  const shopConfigs = [
    {
      fullname: 'Ramesh Shah',
      email: 'shop1@grofast.com',
      phone: '9876502001',
      password: 'password123',
      shopName: 'FreshMart Superstore',
      shopAddress: 'Kalawad Road, Rajkot, Gujarat',
      city: 'Rajkot',
      state: 'Gujarat',
      pincode: '360005',
      latitude: 21.8629,
      longitude: 70.5608,
      businessType: 'grocery',
      description: 'Fresh daily groceries, fruits, dairy, and household essentials delivered fast.',
      tags: ['Grocery', 'Fruits', 'Vegetables', 'Dairy'],
      shopImage: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=800',
      shopBanner: 'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?w=1200',
      aadhaarNumber: '123456789012',
      panNumber: 'ABCDE1234F',
      ifscCode: 'HDFC0001234',
      upiId: 'freshmart@hdfcbank'
    },
    {
      fullname: 'Meera Joshi',
      email: 'shop2@grofast.com',
      phone: '9876502002',
      password: 'password123',
      shopName: 'GreenLeaf Organic Hub',
      shopAddress: 'University Road, Rajkot, Gujarat',
      city: 'Rajkot',
      state: 'Gujarat',
      pincode: '360005',
      latitude: 21.8650,
      longitude: 70.5630,
      businessType: 'vegetables',
      description: 'Farm-fresh organic vegetables, fruits, and artisan bakery goods.',
      tags: ['Organic', 'Vegetables', 'Fruits', 'Bakery'],
      shopImage: 'https://images.unsplash.com/photo-1488459716781-31db52582fe9?w=800',
      shopBanner: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?w=1200',
      aadhaarNumber: '223456789012',
      panNumber: 'FGHIJ5678K',
      ifscCode: 'ICIC0004567',
      upiId: 'greenleaf@icici'
    }
  ];

  const shopRecords = [];
  for (const cfg of shopConfigs) {
    const shopUser = await ensureUser({
      fullname: cfg.fullname,
      email: cfg.email,
      phone: cfg.phone,
      password: cfg.password,
      role: 'admin',
      accountStatus: 'active',
      roleDetails: { shopkeeper: { status: 'active', rejectReason: '' } }
    });

    let sk = await Shopkeeper.findOne({ userId: shopUser._id });
    if (!sk) {
      sk = await Shopkeeper.create({
        userId: shopUser._id,
        shopName: cfg.shopName,
        ownerName: cfg.fullname,
        shopImage: cfg.shopImage,
        licenseNumber: `LIC-${cfg.phone.slice(-4)}`,
        gstNumber: '24ABCDE1234F1Z5'
      });
    }

    let shop = await Shop.findOne({ shopkeeperId: sk._id });
    if (!shop) {
      shop = await Shop.create({
        shopkeeperId: sk._id,
        shopName: cfg.shopName,
        shopAddress: cfg.shopAddress,
        city: cfg.city,
        state: cfg.state,
        pincode: cfg.pincode,
        latitude: cfg.latitude,
        longitude: cfg.longitude,
        businessType: cfg.businessType,
        openingTime: '08:00',
        closingTime: '22:00',
        isOpen: true,
        shopImage: cfg.shopImage,
        shopBanner: cfg.shopBanner,
        rating: 4.7,
        totalReviews: 28,
        commissionRate: 10,
        status: 'ACTIVE',
        isVerified: true,
        verifiedAt: new Date(),
        description: cfg.description,
        tags: cfg.tags
      });
    }

    await ShopkeeperWallet.findOneAndUpdate(
      { shopkeeperId: sk._id },
      { $setOnInsert: { shopkeeperId: sk._id, balance: 0 } },
      { upsert: true }
    );

    await ShopkeeperKYC.findOneAndUpdate(
      { shopkeeperId: sk._id },
      {
        $setOnInsert: {
          shopkeeperId: sk._id,
          ownerNameAsPerID: cfg.fullname,
          aadhaarNumber: cfg.aadhaarNumber,
          aadhaarDocument: 'https://placehold.co/600x400?text=Aadhaar+Verified',
          panNumber: cfg.panNumber,
          panDocument: 'https://placehold.co/600x400?text=PAN+Verified',
          kycStatus: 'APPROVED',
          verifiedBy: superAdmin?._id,
          verifiedAt: new Date()
        }
      },
      { upsert: true }
    );

    await ShopkeeperBankDetails.findOneAndUpdate(
      { shopkeeperId: sk._id },
      {
        $setOnInsert: {
          shopkeeperId: sk._id,
          accountHolderName: cfg.fullname,
          bankAccountNumber: `10002000${cfg.phone.slice(-4)}`,
          ifscCode: cfg.ifscCode,
          bankName: 'HDFC Bank',
          branchName: 'Rajkot Main',
          upiId: cfg.upiId,
          isVerified: true,
          verifiedAt: new Date()
        }
      },
      { upsert: true }
    );

    shopRecords.push({ user: shopUser, shopkeeper: sk, shop });
  }

  // 3. Sample Delivery Boys
  const deliveryConfigs = [
    {
      fullname: 'Vikram Singh',
      firstName: 'Vikram',
      lastName: 'Singh',
      email: 'rider1@grofast.com',
      phone: '9876503001',
      password: 'password123',
      vehicleType: 'bike',
      vehicleNumber: 'GJ-03-AB-1024',
      aadhar: '323456789012',
      lat: 21.8632,
      lng: 70.5610
    },
    {
      fullname: 'Arjun Verma',
      firstName: 'Arjun',
      lastName: 'Verma',
      email: 'rider2@grofast.com',
      phone: '9876503002',
      password: 'password123',
      vehicleType: 'scooter',
      vehicleNumber: 'GJ-03-CD-2048',
      aadhar: '423456789012',
      lat: 21.8645,
      lng: 70.5625
    }
  ];

  for (const dc of deliveryConfigs) {
    const dbUser = await ensureUser({
      fullname: dc.fullname,
      email: dc.email,
      phone: dc.phone,
      password: dc.password,
      role: 'deliveryBoy',
      accountStatus: 'active',
      roleDetails: {
        deliveryBoy: {
          vehicleNumber: dc.vehicleNumber,
          drivingLicense: `DL-${dc.phone.slice(-4)}`,
          deliveryBoyAddress: 'Rajkot, Gujarat',
          deliveryBoyPhone: dc.phone,
          deliveryBoyStatus: 'active',
          Coordinates: { lat: dc.lat, lng: dc.lng }
        }
      }
    });

    await DeliveryBoy.findOneAndUpdate(
      { userId: dbUser._id },
      {
        $setOnInsert: {
          userId: dbUser._id,
          firstName: dc.firstName,
          lastName: dc.lastName,
          vehicleType: dc.vehicleType,
          vehicleNumber: dc.vehicleNumber,
          isOnline: true,
          isAvailable: true,
          isBlocked: false,
          rating: 4.8,
          address: { street: 'Main Road', city: 'Rajkot', state: 'Gujarat', pincode: '360005' }
        }
      },
      { upsert: true }
    );

    await DeliveryBoyWallet.findOneAndUpdate(
      { deliveryBoyId: dbUser._id },
      { $setOnInsert: { deliveryBoyId: dbUser._id, balance: 500, codLimit: 5000 } },
      { upsert: true }
    );

    await DeliveryBoyKYC.findOneAndUpdate(
      { deliveryBoyId: dbUser._id },
      {
        $setOnInsert: {
          deliveryBoyId: dbUser._id,
          aadharNumber: dc.aadhar,
          aadharFrontImage: 'https://placehold.co/600x400?text=Aadhaar+Front',
          aadharBackImage: 'https://placehold.co/600x400?text=Aadhaar+Back',
          drivingLicenseNumber: `GJ032025${dc.phone.slice(-4)}`,
          drivingLicenseFrontImage: 'https://placehold.co/600x400?text=DL+Front',
          drivingLicenseBackImage: 'https://placehold.co/600x400?text=DL+Back',
          profilePhoto: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200',
          vehicleType: dc.vehicleType,
          vehicleNumber: dc.vehicleNumber,
          vehicleRCImage: 'https://placehold.co/600x400?text=Vehicle+RC',
          status: 'approved'
        }
      },
      { upsert: true }
    );

    await DeliveryBoyLocation.findOneAndUpdate(
      { deliveryBoyId: dbUser._id },
      {
        $setOnInsert: {
          deliveryBoyId: dbUser._id,
          latitude: dc.lat,
          longitude: dc.lng,
          location: { type: 'Point', coordinates: [dc.lng, dc.lat] },
          isActive: true
        }
      },
      { upsert: true }
    );
  }

  // 4. Sample Categories
  const categorySpecs = [
    { name: 'Fruits', desc: 'Fresh seasonal fruits', img: 'https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=400' },
    { name: 'Vegetables', desc: 'Farm fresh vegetables', img: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=400' },
    { name: 'Dairy', desc: 'Milk, butter, paneer, and yogurt', img: 'https://images.unsplash.com/photo-1628088062854-d1870b4553da?w=400' },
    { name: 'Bakery', desc: 'Fresh breads, buns, and cakes', img: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=400' },
    { name: 'Beverages', desc: 'Juices, tea, coffee, and soft drinks', img: 'https://images.unsplash.com/photo-1544145945-f90425340c7e?w=400' },
    { name: 'Snacks', desc: 'Crispy chips, biscuits, and namkeen', img: 'https://images.unsplash.com/photo-1599490659213-e2b9527bd087?w=400' }
  ];

  const categoriesMap = {};
  for (const cs of categorySpecs) {
    let cat = await Category.findOne({ categoryName: cs.name });
    if (!cat) {
      cat = await Category.create({
        categoryName: cs.name,
        categoryType: 'parent',
        description: cs.desc,
        categoryImage: cs.img,
        status: 'active',
        createdBy: shopRecords[0].user._id
      });
    }
    categoriesMap[cs.name] = cat;
  }

  // 5. Sample Products
  const productSpecs = [
    { code: 'GF-FRU-001', name: 'Fresh Kashmiri Apples', desc: 'Crisp and sweet Kashmiri red apples.', price: 140, qty: 40, unit: 'kg', cat: 'Fruits', shopIdx: 0, img: 'https://images.unsplash.com/photo-1560806887-1e4cd0b6fac6?w=500' },
    { code: 'GF-FRU-002', name: 'Organic Bananas', desc: 'Ripe yellow robusta bananas.', price: 50, qty: 60, unit: 'dozen', cat: 'Fruits', shopIdx: 1, img: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=500' },
    { code: 'GF-VEG-001', name: 'Fresh Farm Tomatoes', desc: 'Juicy red country tomatoes.', price: 35, qty: 80, unit: 'kg', cat: 'Vegetables', shopIdx: 1, img: 'https://images.unsplash.com/photo-1546094096-0df4bcaaa337?w=500' },
    { code: 'GF-VEG-002', name: 'Organic Potatoes', desc: 'Clean, farm-picked potatoes.', price: 30, qty: 100, unit: 'kg', cat: 'Vegetables', shopIdx: 0, img: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=500' },
    { code: 'GF-DAI-001', name: 'Full Cream Fresh Milk', desc: 'Pasteurized rich full-cream milk.', price: 66, qty: 50, unit: 'L', cat: 'Dairy', shopIdx: 0, img: 'https://images.unsplash.com/photo-1563636619-e9143da7973b?w=500' },
    { code: 'GF-DAI-002', name: 'Fresh Malai Paneer', desc: 'Soft homemade-style cottage cheese.', price: 95, qty: 25, unit: 'pack', cat: 'Dairy', shopIdx: 0, img: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=500' },
    { code: 'GF-BAK-001', name: 'Whole Wheat Bread', desc: '100% whole wheat soft sandwich bread.', price: 45, qty: 30, unit: 'packet', cat: 'Bakery', shopIdx: 1, img: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500' },
    { code: 'GF-BEV-001', name: 'Cold Pressed Orange Juice', desc: 'No added sugar natural orange juice.', price: 110, qty: 20, unit: 'bottle', cat: 'Beverages', shopIdx: 0, img: 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=500' },
    { code: 'GF-SNK-001', name: 'Classic Salted Potato Chips', desc: 'Crispy golden salted chips.', price: 20, qty: 75, unit: 'pack', cat: 'Snacks', shopIdx: 0, img: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=500' },
    { code: 'GF-VEG-003', name: 'Fresh Spinach Bunch', desc: 'Tender green spinach leaves.', price: 25, qty: 8, unit: 'bunch', cat: 'Vegetables', shopIdx: 1, img: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?w=500' }
  ];

  for (const ps of productSpecs) {
    const existing = await Product.findOne({ productCode: ps.code });
    if (!existing) {
      await Product.create({
        productCode: ps.code,
        productName: ps.name,
        productDescription: ps.desc,
        productPrice: ps.price,
        productImage: ps.img,
        productCategory: categoriesMap[ps.cat]._id,
        productQuantity: ps.qty,
        productUnit: ps.unit,
        productRating: 4.5,
        createdBy: shopRecords[ps.shopIdx].user._id
      });
    }
  }

  // 6. Sample Coupons (valid through 2028)
  const validFrom = new Date('2026-01-01T00:00:00Z');
  const validUntil = new Date('2028-12-31T23:59:59Z');
  const couponSpecs = [
    {
      offerName: 'Welcome 10% Off',
      couponCode: 'WELCOME10',
      couponType: 'percentage',
      discountValue: 10,
      maxDiscountAmount: 100,
      minOrderAmount: 50,
      usageLimit: 1000,
      validFrom,
      validUntil,
      status: 'active'
    },
    {
      offerName: 'Flat ₹50 Off on ₹200+',
      couponCode: 'FRESH50',
      couponType: 'flat',
      discountValue: 50,
      maxDiscountAmount: 50,
      minOrderAmount: 200,
      usageLimit: 500,
      validFrom,
      validUntil,
      status: 'active'
    }
  ];

  for (const cp of couponSpecs) {
    await Coupon.findOneAndUpdate(
      { couponCode: cp.couponCode },
      { $setOnInsert: cp },
      { upsert: true }
    );
  }

  // 7. Sample Shop Advertisements (banners & ads)
  const existingAds = await ShopAdvertisement.countDocuments();
  if (existingAds === 0) {
    await ShopAdvertisement.insertMany([
      {
        shopkeeperId: shopRecords[0].shopkeeper._id,
        shopId: shopRecords[0].shop._id,
        title: 'Fresh Fruits & Dairy Festival - Up to 20% Off!',
        image: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=1200',
        type: 'banner',
        targetUrl: `/shop/${shopRecords[0].shop._id}`,
        status: 'active',
        validFrom,
        validUntil
      },
      {
        shopkeeperId: shopRecords[1].shopkeeper._id,
        shopId: shopRecords[1].shop._id,
        title: 'Farm-Fresh Organic Vegetables Delivered in 20 Mins',
        image: 'https://images.unsplash.com/photo-1488459716781-31db52582fe9?w=800',
        type: 'ad',
        targetUrl: `/shop/${shopRecords[1].shop._id}`,
        status: 'active',
        validFrom,
        validUntil
      },
      {
        shopkeeperId: shopRecords[0].shopkeeper._id,
        shopId: shopRecords[0].shop._id,
        title: 'Use code WELCOME10 for 10% Instant Discount',
        image: 'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?w=800',
        type: 'ad',
        targetUrl: '/offers',
        status: 'active',
        validFrom,
        validUntil
      }
    ]);
  }

  console.log('✅ Sample data seeded successfully!');
  console.log('Credentials (sample accounts):');
  console.log('  Customer:    customer@grofast.com / password123');
  console.log('  Shopkeeper1: shop1@grofast.com / password123 (FreshMart Superstore)');
  console.log('  Shopkeeper2: shop2@grofast.com / password123 (GreenLeaf Organic Hub)');
  console.log('  Delivery1:   rider1@grofast.com / password123');
  console.log('  Delivery2:   rider2@grofast.com / password123');
  console.log('  SuperAdmin:  superadmin@gmail.com / superadmin123 (existing)');
  process.exit(0);
}

seed().catch((err) => {
  console.error('❌ Seed error:', err);
  process.exit(1);
});
