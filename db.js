const mongoose = require("mongoose");
const connectDB = async () => {
    try {
        await mongoose.connect(process.env.DB_URI, {
            useNewUrlParser: true,
            useUnifiedTopology: true,
        });
        console.log("DB connected")
    } catch (error) {
        console.log("DB connection error:", error.message)
        process.exit(1)
    }
}

module.exports = connectDB