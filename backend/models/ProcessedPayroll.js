const mongoose = require("mongoose");

const processedPayrollSchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: true,
      trim: true
    },
    company: {
      name: String,
      address: String,
      email: String,
      phone: String,
      paymentMethod: String
    },
    totalEmployees: {
      type: Number,
      required: true,
      min: 0
    },
    payslipsData: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("ProcessedPayroll", processedPayrollSchema);
