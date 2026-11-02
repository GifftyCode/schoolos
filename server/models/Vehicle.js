import mongoose from "mongoose";

const vehicleSchema = new mongoose.Schema(
  {
    registration: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 20 }, // plate number
    name: { type: String, trim: true, maxlength: 60 }, // "Bus 3"
    type: { type: String, enum: ["bus", "minibus", "van", "car"], default: "bus" },
    make: { type: String, trim: true, maxlength: 60 },
    capacity: { type: Number, required: true, min: 1, max: 100 }, // seats for students
    status: { type: String, enum: ["active", "maintenance", "retired"], default: "active", index: true },
    insuranceExpiry: Date,
    roadworthinessExpiry: Date,
    lastServiceDate: Date,
    nextServiceDue: Date,
    notes: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

export default mongoose.model("Vehicle", vehicleSchema);
