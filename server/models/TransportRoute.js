import mongoose from "mongoose";

const time = { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ };
const stopSchema = new mongoose.Schema({ name: { type: String, required: true, trim: true, maxlength: 80 }, pickupTime: time, dropoffTime: time });

// A bus route: an ordered list of stops, the vehicle and the adults who run it.
const routeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300 },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle", default: null },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: "TransportStaff", default: null },
    minder: { type: mongoose.Schema.Types.ObjectId, ref: "TransportStaff", default: null },
    /** In the order the bus visits them in the morning (reversed in the afternoon). */
    stops: { type: [stopSchema], default: [] },
    /** Per-term fee, for information (the finance team bills it). */
    fee: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model("TransportRoute", routeSchema);
