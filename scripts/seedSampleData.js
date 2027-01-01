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

  // 4. Sample Categories (Parents + Child Subcategories)
  const categorySpecs = [
    { name: 'Fruits', desc: 'Fresh seasonal fruits', img: 'https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=400' },
    { name: 'Vegetables', desc: 'Farm fresh vegetables', img: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=400' },
    { name: 'Dairy', desc: 'Milk, butter, paneer, and yogurt', img: 'https://images.unsplash.com/photo-1628088062854-d1870b4553da?w=400' },
    { name: 'Bakery', desc: 'Fresh breads, buns, and cakes', img: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=400' },
    { name: 'Beverages', desc: 'Juices, tea, coffee, and soft drinks', img: 'https://images.unsplash.com/photo-1544145945-f90425340c7e?w=400' },
    { name: 'Snacks', desc: 'Crispy chips, biscuits, and namkeen', img: 'https://images.unsplash.com/photo-1599490659213-e2b9527bd087?w=400' },
    { name: 'Grains & Pulses', desc: 'Basmati rice, toor dal, wheat atta, and staples', img: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=400' },
    { name: 'Spices & Masalas', desc: 'Pure turmeric, cumin, chili powder, and spice blends', img: 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=400' },
    { name: 'Cooking Oils & Ghee', desc: 'Cold-pressed oils and pure cow ghee', img: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=400' },
    { name: 'Personal Care', desc: 'Soaps, shampoos, oral care, and skincare essentials', img: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=400' },
    { name: 'Household & Cleaning', desc: 'Laundry detergents, dishwash gels, and cleaners', img: 'https://images.unsplash.com/photo-1585421514738-01798e348b17?w=400' },
    { name: 'Frozen & Ice Cream', desc: 'Ice creams, frozen green peas, and quick bites', img: 'https://images.unsplash.com/photo-1497034825429-c343d7c6a68f?w=400' }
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

  const childCategorySpecs = [
    { name: 'Fresh Apples & Berries', parent: 'Fruits', desc: 'Crisp apples, berries, and imported fruits', img: 'https://images.unsplash.com/photo-1567306226416-28f0efdc88ce?w=400' },
    { name: 'Leafy Greens', parent: 'Vegetables', desc: 'Spinach, coriander, fenugreek, and herbs', img: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?w=400' },
    { name: 'Milk & Curd', parent: 'Dairy', desc: 'Farm fresh toned milk, full cream milk, and dahi', img: 'https://images.unsplash.com/photo-1563636619-e9143da7973b?w=400' },
    { name: 'Tea & Coffee', parent: 'Beverages', desc: 'Assam tea leaves, green tea, and roast coffee', img: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=400' },
    { name: 'Rice & Atta', parent: 'Grains & Pulses', desc: 'Aged basmati rice and chakki fresh whole wheat atta', img: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=400' },
    { name: 'Biscuits & Cookies', parent: 'Snacks', desc: 'Butter cookies, cream biscuits, and rusks', img: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=400' }
  ];

  for (const ch of childCategorySpecs) {
    let cat = await Category.findOne({ categoryName: ch.name });
    if (!cat && categoriesMap[ch.parent]) {
      cat = await Category.create({
        categoryName: ch.name,
        categoryType: 'child',
        parentCategoryId: categoriesMap[ch.parent]._id,
        description: ch.desc,
        categoryImage: ch.img,
        status: 'active',
        createdBy: shopRecords[0].user._id
      });
    }
    if (cat) categoriesMap[ch.name] = cat;
  }

  // 5. Sample Products (4 products per category across all 18 categories = 72 total)
  const productSpecs = [
    // Fruits (4)
    { code: 'GF-FRU-001', name: 'Fresh Kashmiri Apples', desc: 'Crisp and sweet Kashmiri red apples.', price: 140, qty: 40, unit: 'kg', cat: 'Fruits', shopIdx: 0, img: 'https://images.unsplash.com/photo-1567306226416-28f0efdc88ce?w=500' },
    { code: 'GF-FRU-002', name: 'Organic Bananas', desc: 'Ripe yellow robusta bananas.', price: 50, qty: 60, unit: 'dozen', cat: 'Fruits', shopIdx: 1, img: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=500' },
    { code: 'GF-FRU-003', name: 'Sweet Alphonso Mangoes', desc: 'Juicy ripe summer mangoes sourced directly from orchards.', price: 280, qty: 30, unit: 'kg', cat: 'Fruits', shopIdx: 0, img: 'https://images.unsplash.com/photo-1553279768-865429fa0078?w=500' },
    { code: 'GF-FRU-005', name: 'Fresh Red Pomegranate (Anar)', desc: 'Ruby red sweet pomegranates rich in antioxidants.', price: 180, qty: 35, unit: 'kg', cat: 'Fruits', shopIdx: 1, img: 'https://images.unsplash.com/photo-1541344999736-83eca272f6fc?w=500' },

    // Fresh Apples & Berries (4)
    { code: 'GF-FRU-004', name: 'Seedless Green Grapes', desc: 'Sweet crunchy green seedless grapes.', price: 90, qty: 35, unit: 'kg', cat: 'Fresh Apples & Berries', shopIdx: 1, img: 'https://images.unsplash.com/photo-1537640538966-79f369143f8f?w=500' },
    { code: 'GF-FRU-006', name: 'Imported Royal Gala Apples', desc: 'Crunchy thin-skinned imported Gala apples.', price: 210, qty: 28, unit: 'kg', cat: 'Fresh Apples & Berries', shopIdx: 0, img: 'https://images.unsplash.com/photo-1567306226416-28f0efdc88ce?w=500' },
    { code: 'GF-FRU-007', name: 'Mahabaleshwar Red Strawberries', desc: 'Farm-picked sweet juicy strawberries (250g punnet).', price: 120, qty: 25, unit: 'box', cat: 'Fresh Apples & Berries', shopIdx: 1, img: 'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?w=500' },
    { code: 'GF-FRU-008', name: 'Fresh Imported Blueberries', desc: 'Antioxidant-rich plump blueberries (125g pack).', price: 240, qty: 20, unit: 'box', cat: 'Fresh Apples & Berries', shopIdx: 0, img: 'https://images.unsplash.com/photo-1498557850523-fd3d118b962e?w=500' },

    // Vegetables (4)
    { code: 'GF-VEG-001', name: 'Fresh Farm Tomatoes', desc: 'Juicy red country tomatoes.', price: 35, qty: 80, unit: 'kg', cat: 'Vegetables', shopIdx: 1, img: 'https://images.unsplash.com/photo-1546094096-0df4bcaaa337?w=500' },
    { code: 'GF-VEG-002', name: 'Organic Potatoes', desc: 'Clean, farm-picked potatoes.', price: 30, qty: 100, unit: 'kg', cat: 'Vegetables', shopIdx: 0, img: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=500' },
    { code: 'GF-VEG-004', name: 'Crisp Red Onions', desc: 'Handpicked red cooking onions for daily meals.', price: 42, qty: 90, unit: 'kg', cat: 'Vegetables', shopIdx: 0, img: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?w=500' },
    { code: 'GF-VEG-005', name: 'Fresh Green Broccoli', desc: 'Nutrient-rich fresh green broccoli florets.', price: 75, qty: 25, unit: 'piece', cat: 'Vegetables', shopIdx: 1, img: 'https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?w=500' },

    // Leafy Greens (4)
    { code: 'GF-VEG-003', name: 'Fresh Spinach Bunch', desc: 'Tender green spinach leaves.', price: 25, qty: 20, unit: 'bunch', cat: 'Leafy Greens', shopIdx: 1, img: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?w=500' },
    { code: 'GF-VEG-006', name: 'Fresh Coriander Leaves (Dhania)', desc: 'Aromatic farm-fresh green coriander bunch.', price: 15, qty: 50, unit: 'bunch', cat: 'Leafy Greens', shopIdx: 0, img: 'https://images.unsplash.com/photo-1595855759920-86582396756a?w=500' },
    { code: 'GF-VEG-007', name: 'Organic Methi (Fenugreek) Bunch', desc: 'Crisp green methi leaves cleaned and bunched.', price: 22, qty: 35, unit: 'bunch', cat: 'Leafy Greens', shopIdx: 1, img: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=500' },
    { code: 'GF-VEG-008', name: 'Fresh Mint Leaves (Pudina)', desc: 'Cooling fragrant mint leaves for chutneys and teas.', price: 18, qty: 40, unit: 'bunch', cat: 'Leafy Greens', shopIdx: 0, img: 'https://images.unsplash.com/photo-1628556270448-4d4e4148e1b1?w=500' },

    // Dairy (4)
    { code: 'GF-DAI-002', name: 'Fresh Malai Paneer', desc: 'Soft homemade-style cottage cheese.', price: 95, qty: 25, unit: 'pack', cat: 'Dairy', shopIdx: 0, img: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=500' },
    { code: 'GF-DAI-004', name: 'Salted Table Butter', desc: 'Rich pasteurized creamy butter (500g).', price: 275, qty: 30, unit: 'pack', cat: 'Dairy', shopIdx: 0, img: 'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?w=500' },
    { code: 'GF-DAI-005', name: 'Processed Cheese Slices', desc: 'Individually wrapped cheddar-style cheese slices (10 slices).', price: 145, qty: 40, unit: 'pack', cat: 'Dairy', shopIdx: 1, img: 'https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?w=500' },
    { code: 'GF-DAI-006', name: 'Fresh Low-Fat Cooking Cream', desc: 'Smooth velvety dairy cream for gravies and desserts (250ml).', price: 72, qty: 35, unit: 'pack', cat: 'Dairy', shopIdx: 0, img: 'https://images.unsplash.com/photo-1628088062854-d1870b4553da?w=500' },

    // Milk & Curd (4)
    { code: 'GF-DAI-001', name: 'Full Cream Fresh Milk', desc: 'Pasteurized rich full-cream milk.', price: 66, qty: 50, unit: 'L', cat: 'Milk & Curd', shopIdx: 0, img: 'https://images.unsplash.com/photo-1563636619-e9143da7973b?w=500' },
    { code: 'GF-DAI-003', name: 'Creamy Natural Curd', desc: 'Thick and smooth probiotic farm curd.', price: 48, qty: 40, unit: 'pack', cat: 'Milk & Curd', shopIdx: 1, img: 'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=500' },
    { code: 'GF-DAI-007', name: 'Double Toned Slim Milk', desc: 'Light homogenized milk ideal for fitness & daily tea.', price: 54, qty: 45, unit: 'L', cat: 'Milk & Curd', shopIdx: 0, img: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=500' },
    { code: 'GF-DAI-008', name: 'Spiced Masala Buttermilk (Chaas)', desc: 'Refreshing cumin & coriander flavored probiotic chaas (500ml).', price: 32, qty: 60, unit: 'bottle', cat: 'Milk & Curd', shopIdx: 1, img: 'https://images.unsplash.com/photo-1571212515416-fef01fc43637?w=500' },

    // Bakery (4)
    { code: 'GF-BAK-001', name: 'Whole Wheat Bread', desc: '100% whole wheat soft sandwich bread.', price: 45, qty: 30, unit: 'packet', cat: 'Bakery', shopIdx: 1, img: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500' },
    { code: 'GF-BAK-002', name: 'Multigrain Croissants', desc: 'Flaky buttery freshly baked multigrain croissants.', price: 120, qty: 22, unit: 'box', cat: 'Bakery', shopIdx: 1, img: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=500' },
    { code: 'GF-BAK-003', name: 'Soft Fresh Ladi Pav Buns', desc: 'Fluffy bakery pav buns pack of 6 for vada pav & bhaji.', price: 38, qty: 40, unit: 'packet', cat: 'Bakery', shopIdx: 0, img: 'https://images.unsplash.com/photo-1586444248902-2f64eddc13df?w=500' },
    { code: 'GF-BAK-004', name: 'Rich Belgian Chocolate Muffins', desc: 'Moist double-chocolate baked muffins (pack of 4).', price: 160, qty: 25, unit: 'box', cat: 'Bakery', shopIdx: 0, img: 'https://images.unsplash.com/photo-1607958996333-41aef7caefaa?w=500' },

    // Beverages (4)
    { code: 'GF-BEV-001', name: 'Cold Pressed Orange Juice', desc: 'No added sugar natural orange juice.', price: 110, qty: 20, unit: 'bottle', cat: 'Beverages', shopIdx: 0, img: 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=500' },
    { code: 'GF-BEV-004', name: 'Tender Natural Coconut Water', desc: '100% pure hydrating tender coconut water (1L).', price: 95, qty: 35, unit: 'bottle', cat: 'Beverages', shopIdx: 1, img: 'https://images.unsplash.com/photo-1525385133512-2f3bdd039054?w=500' },
    { code: 'GF-BEV-005', name: 'Chilled Lemon Iced Tea', desc: 'Refreshing brewed black tea infused with zesty lemon.', price: 55, qty: 45, unit: 'can', cat: 'Beverages', shopIdx: 0, img: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=500' },
    { code: 'GF-BEV-006', name: 'Alphonso Mango Fruit Nectar', desc: 'Thick rich mango pulp drink (1L pack).', price: 115, qty: 40, unit: 'pack', cat: 'Beverages', shopIdx: 1, img: 'https://images.unsplash.com/photo-1546173159-315724a31696?w=500' },

    // Tea & Coffee (4)
    { code: 'GF-BEV-002', name: 'Premium Assam Gold Tea', desc: 'Strong and aromatic CTC Assam tea leaves (500g).', price: 240, qty: 45, unit: 'pack', cat: 'Tea & Coffee', shopIdx: 0, img: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=500' },
    { code: 'GF-BEV-003', name: 'Classic Arabica Roast Coffee', desc: 'Smooth rich instant roast coffee jar.', price: 320, qty: 25, unit: 'bottle', cat: 'Tea & Coffee', shopIdx: 1, img: 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=500' },
    { code: 'GF-BEV-007', name: 'Organic Tulsi Green Tea Bags', desc: 'Soothing green tea infused with holy basil leaves (25 bags).', price: 175, qty: 40, unit: 'box', cat: 'Tea & Coffee', shopIdx: 1, img: 'https://images.unsplash.com/photo-1627435601361-ec25f5b1d0e5?w=500' },
    { code: 'GF-BEV-008', name: 'Madras Filter Coffee Powder', desc: '80% Arabica 20% Chicory traditional South Indian decoction blend.', price: 210, qty: 30, unit: 'pack', cat: 'Tea & Coffee', shopIdx: 0, img: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=500' },

    // Snacks (4)
    { code: 'GF-SNK-001', name: 'Classic Salted Potato Chips', desc: 'Crispy golden salted chips.', price: 20, qty: 75, unit: 'pack', cat: 'Snacks', shopIdx: 0, img: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=500' },
    { code: 'GF-SNK-003', name: 'Roasted Peri Peri Makhana', desc: 'Crunchy fox nuts tossed in tangy peri-peri spice.', price: 110, qty: 40, unit: 'pack', cat: 'Snacks', shopIdx: 1, img: 'https://images.unsplash.com/photo-1599490659213-e2b9527bd087?w=500' },
    { code: 'GF-SNK-004', name: 'Crispy Gujarati Bhujia Sev', desc: 'Traditional spicy gram-flour crispy sev namkeen (400g).', price: 98, qty: 55, unit: 'packet', cat: 'Snacks', shopIdx: 0, img: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=500' },
    { code: 'GF-SNK-005', name: 'Masala Roasted Peanuts', desc: 'Crunchy spiced sing bhujia snack (200g).', price: 55, qty: 65, unit: 'pack', cat: 'Snacks', shopIdx: 1, img: 'https://images.unsplash.com/photo-1567892737950-30c4db37cd89?w=500' },

    // Biscuits & Cookies (4)
    { code: 'GF-SNK-002', name: 'Crunchy Chocolate Chip Cookies', desc: 'Rich oven-baked chocolate chip butter cookies.', price: 65, qty: 50, unit: 'packet', cat: 'Biscuits & Cookies', shopIdx: 0, img: 'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?w=500' },
    { code: 'GF-SNK-006', name: 'High Fiber Digestive Biscuits', desc: 'Wholesome wheat digestive biscuits (400g pack).', price: 85, qty: 45, unit: 'packet', cat: 'Biscuits & Cookies', shopIdx: 1, img: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=500' },
    { code: 'GF-SNK-007', name: 'Cardamom Milk Rusk Toast', desc: 'Double-baked crispy elaichi tea-time rusk (300g).', price: 60, qty: 50, unit: 'pack', cat: 'Biscuits & Cookies', shopIdx: 0, img: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500' },
    { code: 'GF-SNK-008', name: 'Classic Jeera Butter Biscuits', desc: 'Savory roasted cumin bakery cookies.', price: 90, qty: 35, unit: 'box', cat: 'Biscuits & Cookies', shopIdx: 1, img: 'https://images.unsplash.com/photo-1590080875515-8a3a8dc5735e?w=500' },

    // Grains & Pulses (4)
    { code: 'GF-GRN-003', name: 'Unpolished Farm Toor Dal', desc: 'Protein-rich natural unpolished yellow pigeon peas (1kg).', price: 165, qty: 60, unit: 'kg', cat: 'Grains & Pulses', shopIdx: 0, img: 'https://images.unsplash.com/photo-1515543904379-3d757afe72e4?w=500' },
    { code: 'GF-GRN-004', name: 'Organic Yellow Moong Dal', desc: 'Quick-cooking split yellow green gram (1kg).', price: 155, qty: 50, unit: 'kg', cat: 'Grains & Pulses', shopIdx: 1, img: 'https://images.unsplash.com/photo-1515543904379-3d757afe72e4?w=500' },
    { code: 'GF-GRN-005', name: 'Premium Kabuli Chana', desc: 'Bold creamy white chickpeas for chole and salads (1kg).', price: 148, qty: 45, unit: 'kg', cat: 'Grains & Pulses', shopIdx: 0, img: 'https://images.unsplash.com/photo-1515543904379-3d757afe72e4?w=500' },
    { code: 'GF-GRN-006', name: 'Whole Grain Rolled Oats', desc: 'High-fiber heart-healthy breakfast rolled oats (1kg).', price: 195, qty: 35, unit: 'pack', cat: 'Grains & Pulses', shopIdx: 1, img: 'https://images.unsplash.com/photo-1517673132405-a56a62b18caf?w=500' },

    // Rice & Atta (4)
    { code: 'GF-GRN-001', name: 'Royal Long Grain Basmati Rice', desc: 'Aged extra-long aromatic basmati rice (5kg).', price: 540, qty: 35, unit: 'pack', cat: 'Rice & Atta', shopIdx: 0, img: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=500' },
    { code: 'GF-GRN-002', name: 'Chakki Fresh Whole Wheat Atta', desc: '100% MP sharbati whole wheat flour (5kg).', price: 245, qty: 40, unit: 'pack', cat: 'Rice & Atta', shopIdx: 1, img: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?w=500' },
    { code: 'GF-GRN-007', name: 'Sona Masoori Raw Rice', desc: 'Lightweight low-starch everyday rice (5kg).', price: 360, qty: 30, unit: 'pack', cat: 'Rice & Atta', shopIdx: 0, img: 'https://images.unsplash.com/photo-1536304993881-ff6e9eefa2a6?w=500' },
    { code: 'GF-GRN-008', name: 'Fine Chana Besan Flour', desc: '100% chana dal stone-ground besan (1kg).', price: 112, qty: 45, unit: 'kg', cat: 'Rice & Atta', shopIdx: 1, img: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500' },

    // Spices & Masalas (4)
    { code: 'GF-SPC-001', name: 'Pure Lakadong Turmeric Powder', desc: 'High-curcumin aromatic haldi powder (200g).', price: 85, qty: 60, unit: 'pack', cat: 'Spices & Masalas', shopIdx: 1, img: 'https://images.unsplash.com/photo-1615485500704-8e990f9900f7?w=500' },
    { code: 'GF-SPC-002', name: 'Whole Cumin Seeds (Jeera)', desc: 'Cleaned aromatic whole cumin seeds (200g).', price: 115, qty: 55, unit: 'pack', cat: 'Spices & Masalas', shopIdx: 0, img: 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=500' },
    { code: 'GF-SPC-003', name: 'Kashmiri Lal Mirch Powder', desc: 'Vibrant red mild-heat chili powder for curries (200g).', price: 125, qty: 50, unit: 'pack', cat: 'Spices & Masalas', shopIdx: 0, img: 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=500' },
    { code: 'GF-SPC-004', name: 'Royal Blended Garam Masala', desc: 'Freshly ground cloves, cardamom, cinnamon & pepper blend (100g).', price: 95, qty: 45, unit: 'box', cat: 'Spices & Masalas', shopIdx: 1, img: 'https://images.unsplash.com/photo-1532336414038-cf19250c5757?w=500' },

    // Cooking Oils & Ghee (4)
    { code: 'GF-OIL-001', name: 'Cold Pressed Groundnut Oil', desc: 'Unrefined wood-pressed pure groundnut oil.', price: 290, qty: 30, unit: 'L', cat: 'Cooking Oils & Ghee', shopIdx: 0, img: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=500' },
    { code: 'GF-OIL-002', name: 'A2 Desi Cow Bilona Ghee', desc: 'Traditional bilona churned aromatic pure ghee (500ml).', price: 650, qty: 20, unit: 'bottle', cat: 'Cooking Oils & Ghee', shopIdx: 1, img: 'https://images.unsplash.com/photo-1631451095765-2c91616fc9e6?w=500' },
    { code: 'GF-OIL-003', name: 'Lite Sunflower Cooking Oil', desc: 'Heart-friendly fortified sunflower oil (1L pouch).', price: 165, qty: 45, unit: 'L', cat: 'Cooking Oils & Ghee', shopIdx: 0, img: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=500' },
    { code: 'GF-OIL-004', name: 'Mediterranean Extra Virgin Olive Oil', desc: 'First cold-pressed virgin olive oil for salads & sautéing (500ml).', price: 590, qty: 25, unit: 'bottle', cat: 'Cooking Oils & Ghee', shopIdx: 1, img: 'https://images.unsplash.com/photo-1510627498534-cf7e9002facc?w=500' },

    // Personal Care (4)
    { code: 'GF-PER-001', name: 'Herbal Neem & Aloe Body Soap', desc: 'Moisturizing natural bath soap pack of 4.', price: 140, qty: 45, unit: 'pack', cat: 'Personal Care', shopIdx: 0, img: 'https://images.unsplash.com/photo-1584305574647-0cc949a2bb9f?w=500' },
    { code: 'GF-PER-002', name: 'Mint Fresh Cavity Guard Toothpaste', desc: 'Herbal peppermint cooling oral care toothpaste (150g).', price: 95, qty: 60, unit: 'pack', cat: 'Personal Care', shopIdx: 0, img: 'https://images.unsplash.com/photo-1607613009820-a29f7bb81c04?w=500' },
    { code: 'GF-PER-003', name: 'Argan Oil Nourishing Shampoo', desc: 'Sulfate-free hydrating shampoo for smooth hair (340ml).', price: 299, qty: 30, unit: 'bottle', cat: 'Personal Care', shopIdx: 1, img: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=500' },
    { code: 'GF-PER-004', name: 'Gentle Aloe & Cucumber Face Wash', desc: 'Soap-free daily purifying facial cleanser (100ml).', price: 175, qty: 35, unit: 'bottle', cat: 'Personal Care', shopIdx: 1, img: 'https://images.unsplash.com/photo-1556228578-8c89e6adf883?w=500' },

    // Household & Cleaning (4)
    { code: 'GF-CLN-001', name: 'Lemon Fresh Dishwash Liquid', desc: 'Concentrated grease-cutting dishwash gel (750ml).', price: 165, qty: 40, unit: 'bottle', cat: 'Household & Cleaning', shopIdx: 0, img: 'https://images.unsplash.com/photo-1585421514738-01798e348b17?w=500' },
    { code: 'GF-CLN-002', name: 'Front Load Matic Laundry Liquid', desc: 'Tough stain removal color-safe washing detergent (1L).', price: 249, qty: 35, unit: 'bottle', cat: 'Household & Cleaning', shopIdx: 0, img: 'https://images.unsplash.com/photo-1582735689369-4fe89db7114c?w=500' },
    { code: 'GF-CLN-003', name: 'Citrus Disinfectant Floor Cleaner', desc: '99.9% germ protection fresh citrus floor cleaner (1L).', price: 185, qty: 40, unit: 'bottle', cat: 'Household & Cleaning', shopIdx: 1, img: 'https://images.unsplash.com/photo-1563453392212-326f5e854473?w=500' },
    { code: 'GF-CLN-004', name: 'Streak-Free Glass & Surface Spray', desc: 'Quick-shine trigger spray for mirrors and kitchen tops (500ml).', price: 130, qty: 30, unit: 'bottle', cat: 'Household & Cleaning', shopIdx: 1, img: 'https://images.unsplash.com/photo-1585421514738-01798e348b17?w=500' },

    // Frozen & Ice Cream (4)
    { code: 'GF-FRZ-001', name: 'Belgian Dark Chocolate Ice Cream', desc: 'Creamy velvety dark chocolate ice cream tub (500ml).', price: 230, qty: 25, unit: 'box', cat: 'Frozen & Ice Cream', shopIdx: 0, img: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=500' },
    { code: 'GF-FRZ-002', name: 'Frozen Sweet Green Peas', desc: 'Tender farm-fresh green peas packed within hours of harvest.', price: 110, qty: 35, unit: 'pack', cat: 'Frozen & Ice Cream', shopIdx: 1, img: 'https://images.unsplash.com/photo-1592394533824-9440e5d68530?w=500' },
    { code: 'GF-FRZ-003', name: 'Madagascar Vanilla Bean Ice Cream', desc: 'Real cream ice cream speckled with rich vanilla pods (500ml).', price: 210, qty: 28, unit: 'box', cat: 'Frozen & Ice Cream', shopIdx: 0, img: 'https://images.unsplash.com/photo-1497034825429-c343d7c6a68f?w=500' },
    { code: 'GF-FRZ-004', name: 'Crispy Salted French Fries', desc: 'Golden Grade-A crispy potato strips ready in 3 mins (425g).', price: 125, qty: 32, unit: 'pack', cat: 'Frozen & Ice Cream', shopIdx: 1, img: 'https://images.unsplash.com/photo-1576107232684-1279f390859f?w=500' }
  ];

  const existingCodes = new Set((await Product.find().select('productCode').lean()).map(p => p.productCode));
  const baseToInsert = [];
  for (const ps of productSpecs) {
    if (!existingCodes.has(ps.code)) {
      existingCodes.add(ps.code);
      baseToInsert.push({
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
  if (baseToInsert.length > 0) {
    await Product.insertMany(baseToInsert);
  }

  // Replace any legacy 404 image URLs on already-seeded sample records
  await Category.updateMany(
    { categoryImage: { $regex: 'photo-1560806887-1e4cd0b6fac6' } },
    { $set: { categoryImage: 'https://images.unsplash.com/photo-1567306226416-28f0efdc88ce?w=400' } }
  );
  await Product.updateMany(
    { productImage: { $regex: 'photo-1560806887-1e4cd0b6fac6' } },
    { $set: { productImage: 'https://images.unsplash.com/photo-1567306226416-28f0efdc88ce?w=500&h=500&fit=crop' } }
  );
  await Product.updateMany(
    { productImage: { $regex: 'photo-1585996746279-142093a67007' } },
    { $set: { productImage: 'https://images.unsplash.com/photo-1515543904379-3d757afe72e4?w=500&h=500&fit=crop' } }
  );
  await Product.updateMany(
    { productImage: { $regex: 'photo-1559591937-e68218c2c38f' } },
    { $set: { productImage: 'https://images.unsplash.com/photo-1607613009820-a29f7bb81c04?w=500&h=500&fit=crop' } }
  );

  // 5B. Add 50 verified-image products to EVERY category (18 categories x 50 = 900 products)
  const categoryCatalogTemplates = {
    'Fruits': {
      unit: 'kg',
      basePrice: 80,
      imgs: [
        'https://images.unsplash.com/photo-1567306226416-28f0efdc88ce?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1553279768-865429fa0078?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1541344999736-83eca272f6fc?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1527325678964-54921661f888?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=500&h=500&fit=crop'
      ],
      items: ['Nagpur Oranges', 'Sweet Lime Mosambi', 'Papaya Honey Gold', 'Green Guava', 'Red Watermelon', 'Golden Pineapple', 'Ripe Sapota Chikoo', 'Kiwi Zespri Green', 'Custard Apple Sitaphal', 'Pears William Green']
    },
    'Fresh Apples & Berries': {
      unit: 'box',
      basePrice: 140,
      imgs: [
        'https://images.unsplash.com/photo-1567306226416-28f0efdc88ce?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1498557850523-fd3d118b962e?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1537640538966-79f369143f8f?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1596591606975-97ee5cef3a1e?w=500&h=500&fit=crop'
      ],
      items: ['Kinnaur Red Apples', 'Fuji Crisp Apples', 'Granny Smith Green Apples', 'Honeycrisp Apples', 'Crimson Seedless Grapes', 'Black Muscat Grapes', 'Ooty Strawberries', 'Wild Cranberries', 'Organic Blackberries', 'Sun-Dried Apricots']
    },
    'Vegetables': {
      unit: 'kg',
      basePrice: 35,
      imgs: [
        'https://images.unsplash.com/photo-1546094096-0df4bcaaa337?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1563565375-f3fdfdbefa83?w=500&h=500&fit=crop'
      ],
      items: ['Desi Carrots', 'Red Bell Pepper', 'Yellow Capsicum', 'Green Capsicum', 'Cauliflower Gobi', 'Green Cabbage', 'Lady Finger Bhindi', 'Bottle Gourd Lauki', 'French Beans', 'Button Mushrooms']
    },
    'Leafy Greens': {
      unit: 'bunch',
      basePrice: 20,
      imgs: [
        'https://images.unsplash.com/photo-1576045057995-568f588f82fb?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1595855759920-86582396756a?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1628556270448-4d4e4148e1b1?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1566385101042-1a0aa0c1268c?w=500&h=500&fit=crop'
      ],
      items: ['Baby Spinach Palak', 'Hydroponic Romaine Lettuce', 'Curly Kale Leaves', 'Fresh Curry Leaves', 'Spring Onion Greens', 'Amaranth Red Chaulai', 'Mustard Sarson Greens', 'Iceberg Lettuce Head', 'Fresh Sweet Basil', 'Arugula Rocket Greens']
    },
    'Dairy': {
      unit: 'pack',
      basePrice: 85,
      imgs: [
        'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1628088062854-d1870b4553da?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1618164436241-4473940d1f5c?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1582722872445-44dc5f7e3c8f?w=500&h=500&fit=crop'
      ],
      items: ['Mozzarella Pizza Cheese', 'Aged Cheddar Block', 'Fresh Cream Cheese', 'Garlic Herb Butter', 'Classic Cheese Spread', 'Unsalted Cooking Butter', 'Low-Fat Malai Paneer', 'Brown Free-Range Eggs', 'White Farm Eggs', 'Condensed Milk Tin']
    },
    'Milk & Curd': {
      unit: 'L',
      basePrice: 52,
      imgs: [
        'https://images.unsplash.com/photo-1563636619-e9143da7973b?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1571212515416-fef01fc43637?w=500&h=500&fit=crop'
      ],
      items: ['A2 Gir Cow Fresh Milk', 'Toned Homogenized Milk', 'Skimmed Lactose-Free Milk', 'Unflavored Almond Milk', 'Unsweetened Soy Milk', 'Thick Greek Strained Yogurt', 'Matka Set Dahi', 'Strawberry Yogurt Cup', 'Mango Creamy Lassi', 'Jeera Masala Chaas']
    },
    'Bakery': {
      unit: 'packet',
      basePrice: 55,
      imgs: [
        'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1586444248902-2f64eddc13df?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1607958996333-41aef7caefaa?w=500&h=500&fit=crop'
      ],
      items: ['Artisan Sourdough Loaf', 'Brown Multigrain Bread', 'Garlic Herb Baguette', 'Soft Burger Buns', 'Pizza Base Whole Wheat', 'Blueberry Bakery Muffins', 'Butter Garlic Breadsticks', 'Cinnamon Glazed Donuts', 'Vanilla Sponge Bar Cake', 'Wheat Burger Rolls']
    },
    'Beverages': {
      unit: 'bottle',
      basePrice: 65,
      imgs: [
        'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1525385133512-2f3bdd039054?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1546173159-315724a31696?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1621506289937-a8e4df240d0b?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1544145945-f90425340c7e?w=500&h=500&fit=crop'
      ],
      items: ['Mixed Berry Fruit Juice', 'Guava Nectar Drink', 'Pomegranate Pressed Juice', 'Sparkling Club Soda', 'Ginger Ale Fizz Drink', 'Mint Mojito Cooler', 'Peach Flavored Iced Tea', 'Electrolyte Sports Drink', 'Rose Sharbat Syrup', 'Cold Chocolate Milkshake']
    },
    'Tea & Coffee': {
      unit: 'pack',
      basePrice: 185,
      imgs: [
        'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1627435601361-ec25f5b1d0e5?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1556881286-fc6915169721?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=500&h=500&fit=crop'
      ],
      items: ['Darjeeling First Flush Tea', 'Masala Chai Premix', 'Lemon Honey Green Tea', 'Chamomile Herbal Infusion', 'Cardamom Elaichi Tea', 'Hazelnut Ground Coffee', 'Espresso Dark Roast Beans', 'Cold Brew Bottle Coffee', 'Instant Classic Cappuccino', 'Decaf Arabica Coffee']
    },
    'Snacks': {
      unit: 'pack',
      basePrice: 45,
      imgs: [
        'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1599490659213-e2b9527bd087?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1567892737950-30c4db37cd89?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1599599810694-b5b37304c041?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1548907040-4baa42d10919?w=500&h=500&fit=crop'
      ],
      items: ['Cream & Onion Chips', 'Spicy Banana Chips', 'Baked Multigrain Nachos', 'Caramel Butter Popcorn', 'Khatta Meetha Namkeen', 'Crispy Moong Dal Snack', 'Salted Cashew Nuts', 'California Roasted Almonds', 'Trail Mix Nuts & Berries', '72% Dark Chocolate Bar']
    },
    'Biscuits & Cookies': {
      unit: 'packet',
      basePrice: 50,
      imgs: [
        'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1590080875515-8a3a8dc5735e?w=500&h=500&fit=crop'
      ],
      items: ['Marie Light Tea Biscuits', 'Oatmeal Raisin Cookies', 'Dark Choco Cream Biscuits', 'Almond Crunch Butter Cookies', 'Honey Oats Crackers', 'Coconut Crisp Cookies', 'Salted Monaco Crackers', 'Vanilla Cream Wafers', 'Suji Elaichi Rusk', 'Whole Wheat Khari Puff']
    },
    'Grains & Pulses': {
      unit: 'kg',
      basePrice: 120,
      imgs: [
        'https://images.unsplash.com/photo-1515543904379-3d757afe72e4?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1517673132405-a56a62b18caf?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=500&h=500&fit=crop'
      ],
      items: ['Organic Chana Dal', 'Whole Green Moong', 'Black Urad Dal Split', 'Red Masoor Dal', 'Kashmiri Rajma Chitra', 'Punjabi Rajma Red', 'White Quinoa Seeds', 'Thick Poha Flakes', 'Organic Dalia Broken Wheat', 'Millets Foxtail Combo']
    },
    'Rice & Atta': {
      unit: 'pack',
      basePrice: 210,
      imgs: [
        'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1536304993881-ff6e9eefa2a6?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500&h=500&fit=crop'
      ],
      items: ['Super Dubar Basmati Rice', 'Brown Fibre Basmati Rice', 'Idli Short Grain Rice', 'Kolam Everyday Steam Rice', 'Multigrain Chakki Atta', 'Khapli Emmer Wheat Atta', 'Gluten-Free Jowar Flour', 'Desi Bajra Pearl Millet Flour', 'Ragi Finger Millet Atta', 'Bombay Sooji Rava Semolina']
    },
    'Spices & Masalas': {
      unit: 'pack',
      basePrice: 75,
      imgs: [
        'https://images.unsplash.com/photo-1615485500704-8e990f9900f7?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1532336414038-cf19250c5757?w=500&h=500&fit=crop'
      ],
      items: ['Coriander Dhania Powder', 'Kitchen King Masala', 'Chole Spice Blend', 'Pav Bhaji Masala', 'Sambar Authentic Powder', 'Whole Green Cardamom', 'Ceylon Cinnamon Sticks', 'Tellicherry Black Pepper', 'Roasted Kasuri Methi', 'Pink Himalayan Rock Salt']
    },
    'Cooking Oils & Ghee': {
      unit: 'L',
      basePrice: 220,
      imgs: [
        'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1631451095765-2c91616fc9e6?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1510627498534-cf7e9002facc?w=500&h=500&fit=crop'
      ],
      items: ['Kachi Ghani Mustard Oil', 'Cold Pressed Sesame Oil', 'Virgin Organic Coconut Oil', 'Rice Bran Health Oil', 'Soyabean Cooking Oil', 'Pure Buffalo Danedar Ghee', 'Vedic Grass-Fed Cow Ghee', 'Light Pomace Olive Oil', 'Flaxseed Omega Cooking Oil', 'Canola Lite Cooking Oil']
    },
    'Personal Care': {
      unit: 'bottle',
      basePrice: 145,
      imgs: [
        'https://images.unsplash.com/photo-1584305574647-0cc949a2bb9f?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1556228578-8c89e6adf883?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1607613009820-a29f7bb81c04?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1556228578-0d85b1a4d571?w=500&h=500&fit=crop'
      ],
      items: ['Lavender Relax Body Wash', 'Charcoal Bamboo Toothbrush', 'Daily SPF 30 Moisturizer', 'Onion Biotin Hair Conditioner', 'Vitamin C Glow Serum', 'Tea Tree Anti-Dandruff Shampoo', 'Coconut Milk Hand Cream', 'Natural Sandalwood Bath Bar', 'Aloe Vera Soothing Body Gel', 'Peppermint Fresh Mouthwash']
    },
    'Household & Cleaning': {
      unit: 'bottle',
      basePrice: 140,
      imgs: [
        'https://images.unsplash.com/photo-1585421514738-01798e348b17?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1582735689369-4fe89db7114c?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1563453392212-326f5e854473?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1622398925373-3f91b1e275f5?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1583947215259-38e31be8751f?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1610557892470-55d9e80c0bce?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1584556812952-905ffd0c611a?w=500&h=500&fit=crop'
      ],
      items: ['Lavender Liquid Detergent', 'Absorbent Kitchen Paper Rolls', 'Ultra Soft 3-Ply Toilet Tissues', 'Disinfectant Bathroom Cleaner', 'Heavy Duty Steel Scrubbers', 'Fabric Softener Morning Fresh', 'Bio-Enzyme Kitchen Degreaser', 'Microfiber Cleaning Cloth Set', 'Compostable Garbage Bags', 'Lemongrass Room Freshener Spray']
    },
    'Frozen & Ice Cream': {
      unit: 'pack',
      basePrice: 135,
      imgs: [
        'https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1592394533824-9440e5d68530?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1497034825429-c343d7c6a68f?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1576107232684-1279f390859f?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1570197788417-0e82375c9371?w=500&h=500&fit=crop',
        'https://images.unsplash.com/photo-1580910365203-91ea9115a319?w=500&h=500&fit=crop'
      ],
      items: ['Sweet American Corn Kernels', 'Frozen Mixed Veg Medley', 'Aloo Tikki Crispy Patties', 'Chilli Garlic Potato Shots', 'Malai Paneer Paratha Frozen', 'Rajbhog Saffron Ice Cream', 'Butterscotch Crunch Tub', 'Kesar Pista Kulfi Sticks', 'Mango Alphonso Sorbet', 'Choco-Chip Waffle Cones']
    }
  };

  const tierVariants = [
    { label: 'Classic Pack', mul: 1.0 },
    { label: 'Value Saver Pack', mul: 1.75 },
    { label: 'Family Jumbo Pack', mul: 2.5 },
    { label: 'Organic Select', mul: 1.3 },
    { label: 'Premium Grade', mul: 1.5 }
  ];

  const allCategoryNames = [...categorySpecs.map(c => c.name), ...childCategorySpecs.map(c => c.name)];
  const bulkToInsert = [];

  allCategoryNames.forEach((catName, catIdx) => {
    const tpl = categoryCatalogTemplates[catName];
    const catDoc = categoriesMap[catName];
    if (!tpl || !catDoc) return;

    let itemNumber = 1;
    for (let i = 0; i < tpl.items.length; i++) {
      for (let v = 0; v < tierVariants.length; v++) {
        const code = `GF-C${String(catIdx + 1).padStart(2, '0')}-${String(itemNumber).padStart(3, '0')}`;
        itemNumber++;
        if (existingCodes.has(code)) continue;
        existingCodes.add(code);

        const baseName = tpl.items[i];
        const variant = tierVariants[v];
        const imgUrl = tpl.imgs[(i + v) % tpl.imgs.length];
        const price = Math.max(15, Math.round(tpl.basePrice * variant.mul + ((i * 7 + v * 5) % 25)));
        const qty = 25 + ((i * 9 + v * 7) % 60);
        const shopIdx = (catIdx + i + v) % 2;

        bulkToInsert.push({
          productCode: code,
          productName: `${baseName} (${variant.label})`,
          productDescription: `Fresh quality ${baseName} in ${variant.label} for everyday convenience in ${catName}.`,
          productPrice: price,
          productImage: imgUrl,
          productCategory: catDoc._id,
          productQuantity: qty,
          productUnit: tpl.unit,
          productRating: Number((4.2 + ((i + v) % 8) * 0.1).toFixed(1)),
          createdBy: shopRecords[shopIdx].user._id
        });
      }
    }
  });

  if (bulkToInsert.length > 0) {
    await Product.insertMany(bulkToInsert);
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
