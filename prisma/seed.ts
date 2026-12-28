import "dotenv/config";

async function main() {
  console.log("No demo seed data. Use the /setup page on first run to create the owner account and restaurant.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
