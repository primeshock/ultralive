// Run with: NEW_OWNER_USERNAME=newname [OLD_OWNER_USERNAME=oldname] node scripts/reset-owner-username.js
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../src/models/User');

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;
const OLD_USERNAME = String(process.env.OLD_OWNER_USERNAME || '').trim().toLowerCase();
const NEW_USERNAME = String(process.env.NEW_OWNER_USERNAME || '').trim().toLowerCase();

if (!USERNAME_RE.test(NEW_USERNAME)) {
  console.error('❌ NEW_OWNER_USERNAME must be 3-24 chars (a-z, 0-9, _).');
  process.exit(1);
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  const query = OLD_USERNAME
    ? { username: OLD_USERNAME, role: { $in: ['SUPER_OWNER', 'owner'] } }
    : { role: { $in: ['SUPER_OWNER', 'owner'] } };

  const owner = await User.findOne(query).sort({ createdAt: 1 });
  if (!owner) {
    console.error('❌ Owner account not found.');
    process.exit(1);
  }

  const conflict = await User.findOne({ username: NEW_USERNAME, _id: { $ne: owner._id } });
  if (conflict) {
    console.error(`❌ Username "${NEW_USERNAME}" is already taken.`);
    process.exit(1);
  }

  const prev = owner.username;
  owner.username = NEW_USERNAME;
  if (!owner.displayName || owner.displayName === prev) owner.displayName = NEW_USERNAME;
  await owner.save();
  console.log(`✅ Owner username updated: ${prev} -> ${NEW_USERNAME}`);

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('❌ Failed to update owner username:', err.message);
  process.exit(1);
});
