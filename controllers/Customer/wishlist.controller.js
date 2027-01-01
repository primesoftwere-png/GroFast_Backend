const mongoose = require("mongoose");
const Wishlist = require("../../models/Customer/Wishlist");
const Product = require("../../models/Product.model");
require("../../models/ProductCategory.model");

// ✅ Add to Wishlist (idempotent & race-safe)
exports.addToWishlist = async (req, res) => {
  try {
    const customerId = req.body?.customerId || req.body?.userId || req.user?._id;
    const productId = req.body?.productId;

    if (!customerId || !productId) {
      return res.status(400).json({ success: false, message: "customerId and productId are required" });
    }

    if (!mongoose.Types.ObjectId.isValid(customerId) || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ success: false, message: "Invalid customerId or productId" });
    }

    // Check if product exists
    const productExists = await Product.findById(productId);
    if (!productExists) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    // Return success if already in wishlist so duplicate taps / stale clients do not error
    const existingWishlist = await Wishlist.findOne({ customerId, productId }).populate({
      path: "productId",
      populate: { path: "productCategory", select: "categoryName" }
    });
    if (existingWishlist) {
      return res.status(200).json({
        success: true,
        alreadyExists: true,
        message: "Product already in wishlist",
        data: existingWishlist,
      });
    }

    const newWishlistItem = new Wishlist({
      customerId,
      productId,
    });

    await newWishlistItem.save();
    await newWishlistItem.populate({
      path: "productId",
      populate: { path: "productCategory", select: "categoryName" }
    });

    return res.status(201).json({
      success: true,
      message: "Product added to wishlist successfully",
      data: newWishlistItem,
    });
  } catch (error) {
    // Handle concurrent double-click duplicate key race gracefully
    if (error?.code === 11000) {
      const existing = await Wishlist.findOne({
        customerId: req.body?.customerId || req.body?.userId || req.user?._id,
        productId: req.body?.productId,
      }).populate({
        path: "productId",
        populate: { path: "productCategory", select: "categoryName" }
      });
      return res.status(200).json({
        success: true,
        alreadyExists: true,
        message: "Product already in wishlist",
        data: existing,
      });
    }
    console.error("Error in addToWishlist:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

// ✅ Remove from Wishlist (supports body or query params and idempotent delete)
exports.removeFromWishlist = async (req, res) => {
  try {
    const customerId = req.body?.customerId || req.body?.userId || req.query?.customerId || req.query?.userId || req.user?._id;
    const productId = req.body?.productId || req.query?.productId;

    if (!customerId || !productId) {
      return res.status(400).json({ success: false, message: "customerId and productId are required" });
    }

    if (!mongoose.Types.ObjectId.isValid(customerId) || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ success: false, message: "Invalid customerId or productId" });
    }

    await Wishlist.findOneAndDelete({ customerId, productId });

    return res.status(200).json({
      success: true,
      message: "Product removed from wishlist successfully",
    });
  } catch (error) {
    console.error("Error in removeFromWishlist:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};

// ✅ Get Wishlist by Customer
exports.getWishlist = async (req, res) => {
  try {
    const { customerId } = req.params;

    if (!customerId) {
      return res.status(400).json({ success: false, message: "customerId is required" });
    }

    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      return res.status(400).json({ success: false, message: "Invalid customerId" });
    }

    const wishlistItems = await Wishlist.find({ customerId }).populate({
      path: "productId",
      populate: { path: "productCategory", select: "categoryName" }
    });

    // Exclude orphaned entries where the referenced product no longer exists
    const validItems = wishlistItems.filter((item) => item.productId !== null);

    return res.status(200).json({
      success: true,
      message: "Wishlist retrieved successfully",
      data: validItems,
    });
  } catch (error) {
    console.error("Error in getWishlist:", error);
    return res.status(500).json({ success: false, message: "Internal server error", error: error.message });
  }
};
