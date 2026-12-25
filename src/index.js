// nạp biến môi trường trước mọi module khác vì một số module đọc env ngay khi import
import "dotenv/config";
import { createServer } from "http";

import { createApp } from "./app.js";
import { connectDB } from "./config/database.js";
import { createSocketServer } from "./socket/createSocketServer.js";
// Firebase
import "./config/firebase.js";

const port = process.env.PORT || 5000;
const app = createApp();
const httpServer = createServer(app);
createSocketServer(httpServer, app);

httpServer.listen(port, () => {
  connectDB();
  console.log(`connect sever successful at http://localhost:${port}`);
});
