import mongoose from "mongoose";

// Atomic counters per sequence name. Using findOneAndUpdate with $inc is
// concurrency-safe (two simultaneous "create student" requests can never
// get the same number), unlike counting existing documents.
const counterSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true }, // e.g. "student", "staff"
  value: { type: Number, default: 0 },
});

const Counter = mongoose.model("Counter", counterSchema);

export async function getNextSequence(name) {
  const counter = await Counter.findOneAndUpdate(
    { name },
    { $inc: { value: 1 } },
    { new: true, upsert: true }
  );
  return counter.value;
}

export default Counter;
