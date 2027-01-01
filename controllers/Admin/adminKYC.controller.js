// controllers/Admin/adminKYC.controller.js
const DeliveryBoyKYC = require("../../models/DeliveryBoy/DeliveryBoyKYC");
const ShopkeeperKYC = require("../../models/ShopKeeper/ShopkeeperKYC");
const DeliveryBoy = require("../../models/DeliveryBoy/DeliveryBoy");
const User = require("../../models/user.model");
const Shopkeeper = require("../../models/ShopKeeper/Shopkeeper");
const Shop = require("../../models/ShopKeeper/Shop");

// ==================== DELIVERY BOY KYC MANAGEMENT ====================

// ✅ Get All Pending Delivery Boy KYCs
module.exports.getPendingDeliveryBoyKYCs = async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (page - 1) * limit;

    // Find users with deliveryBoy role who are not yet active or still pending
    const pendingQuery = {
      role: 'deliveryBoy',
      $or: [
        { accountStatus: 'pending' },
        { 'roleDetails.deliveryBoy.deliveryBoyStatus': { $in: ['inactive', 'pending'] } },
        { 'roleDetails.deliveryBoy.deliveryBoyStatus': { $exists: false } }
      ]
    };

    const pendingUsers = await User.find(pendingQuery)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    const total = await User.countDocuments(pendingQuery);

    const kycs = await Promise.all(
      pendingUsers.map(async (user) => {
        const deliveryBoyProfile = await DeliveryBoy.findOne({ userId: user._id });
        let kycData = await DeliveryBoyKYC.findOne({ deliveryBoyId: user._id });
        
        return {
          ...user,
          deliveryBoyProfile: deliveryBoyProfile || null,
          kycDetails: kycData || null,
          kycStatus: kycData ? kycData.status.toUpperCase() : 'NOT_SUBMITTED'
        };
      })
    );

    return res.status(200).json({
      success: true,
      message: "Pending delivery boys retrieved successfully",
      data: {
        kycs,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(total / limit),
          totalItems: total,
          itemsPerPage: parseInt(limit)
        }
      }
    });

  } catch (error) {
    console.error("Get pending delivery boy KYCs error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// ✅ Get All Delivery Boy KYCs (with filters)
module.exports.getAllDeliveryBoyKYCs = async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const skip = (page - 1) * limit;

    const filter = {};
    if (status && ['pending', 'approved', 'rejected'].includes(status)) {
      filter.status = status;
    }

    const kycs = await DeliveryBoyKYC.find(filter)
      .populate('deliveryBoyId', 'fullname email phone')
      .populate('verifiedBy', 'fullname email')
      .sort({ submittedAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await DeliveryBoyKYC.countDocuments(filter);

    return res.status(200).json({
      success: true,
      message: "Delivery boy KYCs retrieved successfully",
      data: {
        kycs,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(total / limit),
          totalItems: total,
          itemsPerPage: parseInt(limit)
        }
      }
    });

  } catch (error) {
    console.error("Get all delivery boy KYCs error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// ✅ Get Single Delivery Boy KYC Details
module.exports.getDeliveryBoyKYCDetails = async (req, res) => {
  try {
    const { kycId } = req.params;

    const kyc = await DeliveryBoyKYC.findById(kycId)
      .populate('deliveryBoyId', 'fullname email phone')
      .populate('verifiedBy', 'fullname email');

    if (!kyc) {
      return res.status(404).json({
        success: false,
        message: "KYC not found"
      });
    }

    // Get delivery boy details
    const deliveryBoy = await DeliveryBoy.findOne({ userId: kyc.deliveryBoyId._id });

    return res.status(200).json({
      success: true,
      message: "KYC details retrieved successfully",
      data: {
        kyc,
        deliveryBoy
      }
    });

  } catch (error) {
    console.error("Get delivery boy KYC details error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// ✅ Approve Delivery Boy KYC
module.exports.approveDeliveryBoyKYC = async (req, res) => {
  try {
    const { kycId } = req.params;
    const adminId = req.user._id;

    let kyc = await DeliveryBoyKYC.findById(kycId);
    if (!kyc) {
      kyc = await DeliveryBoyKYC.findOne({ deliveryBoyId: kycId });
    }

    if (!kyc) {
      // Allow approving by User ID even if KYC doc wasn't created separately
      const pendingUser = await User.findOne({ _id: kycId, role: 'deliveryBoy' });
      if (!pendingUser) {
        return res.status(404).json({
          success: false,
          message: "KYC or Delivery boy not found"
        });
      }

      await User.findByIdAndUpdate(pendingUser._id, {
        accountStatus: 'active',
        'roleDetails.deliveryBoy.deliveryBoyStatus': 'active'
      });
      await DeliveryBoy.findOneAndUpdate(
        { userId: pendingUser._id },
        { isBlocked: false, isVerified: true, kycStatus: 'approved' }
      );

      return res.status(200).json({
        success: true,
        message: "Delivery boy verified successfully",
        data: {
          userId: pendingUser._id,
          status: 'approved',
          verifiedAt: new Date()
        }
      });
    }

    if (kyc.status === 'approved') {
      // Still ensure User & DeliveryBoy profile are synced to active so login never fails
      await User.findByIdAndUpdate(kyc.deliveryBoyId, {
        accountStatus: 'active',
        'roleDetails.deliveryBoy.deliveryBoyStatus': 'active'
      });
      await DeliveryBoy.findOneAndUpdate(
        { userId: kyc.deliveryBoyId },
        { isBlocked: false, isVerified: true, kycStatus: 'approved' }
      );
      return res.status(200).json({
        success: true,
        message: "Delivery boy KYC is approved",
        data: {
          kycId: kyc._id,
          status: kyc.status,
          verifiedAt: kyc.verifiedAt
        }
      });
    }

    // Update KYC status
    kyc.status = 'approved';
    kyc.rejectionReason = null;
    kyc.verifiedBy = adminId;
    kyc.verifiedAt = Date.now();
    await kyc.save();

    // Update User and DeliveryBoy profile so delivery boy can log in immediately
    await User.findByIdAndUpdate(
      kyc.deliveryBoyId,
      {
        accountStatus: 'active',
        'roleDetails.deliveryBoy.deliveryBoyStatus': 'active'
      }
    );
    await DeliveryBoy.findOneAndUpdate(
      { userId: kyc.deliveryBoyId },
      { isBlocked: false, isVerified: true, kycStatus: 'approved' }
    );

    return res.status(200).json({
      success: true,
      message: "Delivery boy KYC approved successfully",
      data: {
        kycId: kyc._id,
        status: kyc.status,
        verifiedAt: kyc.verifiedAt
      }
    });

  } catch (error) {
    console.error("Approve delivery boy KYC error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// ✅ Reject Delivery Boy KYC
module.exports.rejectDeliveryBoyKYC = async (req, res) => {
  try {
    const { kycId } = req.params;
    const { rejectionReason } = req.body;
    const adminId = req.user._id;

    if (!rejectionReason || rejectionReason.trim() === '') {
      return res.status(400).json({
        success: false,
        message: "Rejection reason is required"
      });
    }

    const kyc = await DeliveryBoyKYC.findById(kycId);

    if (!kyc) {
      return res.status(404).json({
        success: false,
        message: "KYC not found"
      });
    }

    // Update KYC status
    kyc.status = 'rejected';
    kyc.rejectionReason = rejectionReason.trim();
    kyc.verifiedBy = adminId;
    kyc.verifiedAt = Date.now();
    await kyc.save();

    // Update User model to make delivery boy inactive/blocked
    await User.findByIdAndUpdate(
      kyc.deliveryBoyId,
      { 'roleDetails.deliveryBoy.deliveryBoyStatus': 'inactive' }
    );

    return res.status(200).json({
      success: true,
      message: "Delivery boy KYC rejected",
      data: {
        kycId: kyc._id,
        status: kyc.status,
        rejectionReason: kyc.rejectionReason,
        verifiedAt: kyc.verifiedAt
      }
    });

  } catch (error) {
    console.error("Reject delivery boy KYC error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// ==================== SHOPKEEPER KYC MANAGEMENT ====================

// ✅ Get All Pending Shopkeeper KYCs
module.exports.getPendingShopkeeperKYCs = async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (page - 1) * limit;

    // Find users with pending/inactive shopkeeper status
    const pendingQuery = {
      role: 'admin',
      $or: [
        { accountStatus: 'pending' },
        { 'roleDetails.shopkeeper.status': { $in: ['pending', 'inactive'] } },
        { 'roleDetails.shopkeeper.status': { $exists: false } }
      ]
    };

    const pendingUsers = await User.find(pendingQuery)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    const total = await User.countDocuments(pendingQuery);

    const kycs = await Promise.all(
      pendingUsers.map(async (user) => {
        const shopkeeperProfile = await Shopkeeper.findOne({ userId: user._id });
        let kycData = null;
        
        if (shopkeeperProfile) {
          kycData = await ShopkeeperKYC.findOne({ shopkeeperId: shopkeeperProfile._id });
        }

        // Return a combined object that provides all necessary data for the admin
        return {
          ...user,
          shopkeeperProfile: shopkeeperProfile || null,
          kycDetails: kycData || null,
          kycStatus: kycData ? kycData.kycStatus : 'NOT_SUBMITTED'
        };
      })
    );

    return res.status(200).json({
      success: true,
      message: "Pending shopkeepers retrieved successfully",
      data: {
        kycs,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(total / limit),
          totalItems: total,
          itemsPerPage: parseInt(limit)
        }
      }
    });

  } catch (error) {
    console.error("Get pending shopkeeper KYCs error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// ✅ Get All Shopkeeper KYCs (with filters)
module.exports.getAllShopkeeperKYCs = async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const skip = (page - 1) * limit;

    const filter = {};
    if (status && ['PENDING', 'APPROVED', 'REJECTED'].includes(status.toUpperCase())) {
      filter.kycStatus = status.toUpperCase();
    }

    const kycs = await ShopkeeperKYC.find(filter)
      .populate({
        path: 'shopkeeperId',
        populate: {
          path: 'userId',
          select: 'fullname email phone'
        }
      })
      .populate('verifiedBy', 'fullname email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await ShopkeeperKYC.countDocuments(filter);

    return res.status(200).json({
      success: true,
      message: "Shopkeeper KYCs retrieved successfully",
      data: {
        kycs,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(total / limit),
          totalItems: total,
          itemsPerPage: parseInt(limit)
        }
      }
    });

  } catch (error) {
    console.error("Get all shopkeeper KYCs error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// ✅ Get Single Shopkeeper KYC Details
module.exports.getShopkeeperKYCDetails = async (req, res) => {
  try {
    const { kycId } = req.params;

    // 1. Try to find by actual KYC ID
    let kyc = await ShopkeeperKYC.findById(kycId)
      .populate({
        path: 'shopkeeperId',
        populate: {
          path: 'userId',
          select: 'fullname email phone'
        }
      })
      .populate('verifiedBy', 'fullname email');

    // 2. If not found, try to find by Shopkeeper Profile ID
    if (!kyc) {
      kyc = await ShopkeeperKYC.findOne({ shopkeeperId: kycId })
        .populate({
          path: 'shopkeeperId',
          populate: {
            path: 'userId',
            select: 'fullname email phone'
          }
        })
        .populate('verifiedBy', 'fullname email');
    }

    // 3. If still not found, try to find by Shopkeeper Profile ID or User ID
    let shopkeeperProfile = null;
    let user = null;
    
    if (!kyc) {
      // First check if kycId is a Shopkeeper Profile ID
      shopkeeperProfile = await Shopkeeper.findById(kycId).populate('userId', 'fullname email phone');
      
      // If not, check if it's a User ID
      if (!shopkeeperProfile) {
        shopkeeperProfile = await Shopkeeper.findOne({ userId: kycId }).populate('userId', 'fullname email phone');
      }

      if (shopkeeperProfile) {
        kyc = await ShopkeeperKYC.findOne({ shopkeeperId: shopkeeperProfile._id })
          .populate({
            path: 'shopkeeperId',
            populate: {
              path: 'userId',
              select: 'fullname email phone'
            }
          })
          .populate('verifiedBy', 'fullname email');
      } else {
        // Fallback: check if the ID is just a User ID who hasn't even created a profile
        user = await User.findById(kycId).select('fullname email phone');
      }
    }

    if (!kyc) {
      // If we couldn't find a KYC document, but we found a shopkeeper profile or user,
      // return a graceful response instead of 404 so the frontend can still display basic info
      if (shopkeeperProfile || user) {
        return res.status(200).json({
          success: true,
          message: "KYC not submitted yet",
          data: {
            kyc: {
              kycStatus: 'NOT_SUBMITTED',
              shopkeeperId: shopkeeperProfile || { userId: user }
            }
          }
        });
      }

      return res.status(404).json({
        success: false,
        message: "KYC or Shopkeeper not found"
      });
    }

    return res.status(200).json({
      success: true,
      message: "KYC details retrieved successfully",
      data: {
        kyc
      }
    });

  } catch (error) {
    console.error("Get shopkeeper KYC details error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// ✅ Approve Shopkeeper KYC
module.exports.approveShopkeeperKYC = async (req, res) => {
  try {
    const { kycId } = req.params;
    const adminId = req.user._id;

    let kyc = await ShopkeeperKYC.findById(kycId).populate('shopkeeperId');
    if (!kyc) {
      kyc = await ShopkeeperKYC.findOne({ shopkeeperId: kycId }).populate('shopkeeperId');
    }
    if (!kyc) {
      const skByUser = await Shopkeeper.findOne({ userId: kycId });
      if (skByUser) {
        kyc = await ShopkeeperKYC.findOne({ shopkeeperId: skByUser._id }).populate('shopkeeperId');
      }
    }

    if (!kyc) {
      // Allow verifying by Shopkeeper or User ID directly if KYC document wasn't created separately
      const skProfile = (await Shopkeeper.findById(kycId)) || (await Shopkeeper.findOne({ userId: kycId }));
      const targetUserId = skProfile?.userId || kycId;
      const targetUser = await User.findOne({ _id: targetUserId, role: 'admin' });
      if (!targetUser) {
        return res.status(404).json({
          success: false,
          message: "KYC or Shopkeeper not found"
        });
      }

      await User.findByIdAndUpdate(targetUser._id, {
        accountStatus: 'active',
        'roleDetails.shopkeeper.status': 'active',
        'roleDetails.shopkeeper.rejectReason': null,
        'roleDetails.shopkeeper.approvedAt': Date.now()
      });
      if (skProfile) {
        await Shop.findOneAndUpdate(
          { shopkeeperId: skProfile._id },
          { status: 'ACTIVE', isVerified: true, verifiedAt: Date.now(), isOpen: true }
        );
      }

      return res.status(200).json({
        success: true,
        message: "Shopkeeper verified successfully",
        data: {
          userId: targetUser._id,
          status: 'APPROVED',
          verifiedAt: new Date()
        }
      });
    }

    if (kyc.kycStatus === 'APPROVED') {
      if (kyc.shopkeeperId && kyc.shopkeeperId.userId) {
        await User.findByIdAndUpdate(kyc.shopkeeperId.userId, {
          accountStatus: 'active',
          'roleDetails.shopkeeper.status': 'active',
          'roleDetails.shopkeeper.rejectReason': null,
          'roleDetails.shopkeeper.approvedAt': Date.now()
        });
        await Shop.findOneAndUpdate(
          { shopkeeperId: kyc.shopkeeperId._id },
          { status: 'ACTIVE', isVerified: true, verifiedAt: Date.now(), isOpen: true }
        );
      }
      return res.status(200).json({
        success: true,
        message: "Shopkeeper KYC is approved",
        data: {
          kycId: kyc._id,
          status: kyc.kycStatus,
          verifiedAt: kyc.verifiedAt
        }
      });
    }

    // Update KYC status
    kyc.kycStatus = 'APPROVED';
    kyc.rejectionReason = null;
    kyc.verifiedBy = adminId;
    kyc.verifiedAt = Date.now();
    await kyc.save();

    // Update User and Shop so shopkeeper can log in and operate immediately
    if (kyc.shopkeeperId && kyc.shopkeeperId.userId) {
      await User.findByIdAndUpdate(kyc.shopkeeperId.userId, {
        accountStatus: 'active',
        'roleDetails.shopkeeper.status': 'active',
        'roleDetails.shopkeeper.rejectReason': null,
        'roleDetails.shopkeeper.approvedAt': Date.now()
      });

      await Shop.findOneAndUpdate(
        { shopkeeperId: kyc.shopkeeperId._id },
        { status: 'ACTIVE', isVerified: true, verifiedAt: Date.now(), isOpen: true }
      );
    }

    return res.status(200).json({
      success: true,
      message: "Shopkeeper KYC approved successfully",
      data: {
        kycId: kyc._id,
        status: kyc.kycStatus,
        verifiedAt: kyc.verifiedAt
      }
    });

  } catch (error) {
    console.error("Approve shopkeeper KYC error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// ✅ Reject Shopkeeper KYC
module.exports.rejectShopkeeperKYC = async (req, res) => {
  try {
    const { kycId } = req.params;
    const { rejectionReason } = req.body;
    const adminId = req.user._id;

    if (!rejectionReason || rejectionReason.trim() === '') {
      return res.status(400).json({
        success: false,
        message: "Rejection reason is required"
      });
    }

    const kyc = await ShopkeeperKYC.findById(kycId).populate('shopkeeperId');

    if (!kyc) {
      return res.status(404).json({
        success: false,
        message: "KYC not found"
      });
    }

    // Update KYC status
    kyc.kycStatus = 'REJECTED';
    kyc.rejectionReason = rejectionReason.trim();
    kyc.verifiedBy = adminId;
    kyc.verifiedAt = Date.now();
    await kyc.save();

    // Update user roleDetails to mark shopkeeper as rejected
    if (kyc.shopkeeperId && kyc.shopkeeperId.userId) {
      await User.findByIdAndUpdate(kyc.shopkeeperId.userId, {
        'roleDetails.shopkeeper.status': 'rejected',
        'roleDetails.shopkeeper.rejectReason': rejectionReason.trim()
      });
    }

    return res.status(200).json({
      success: true,
      message: "Shopkeeper KYC rejected",
      data: {
        kycId: kyc._id,
        status: kyc.kycStatus,
        rejectionReason: kyc.rejectionReason,
        verifiedAt: kyc.verifiedAt
      }
    });

  } catch (error) {
    console.error("Reject shopkeeper KYC error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};
