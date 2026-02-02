require("dotenv").config();
const { Client, GatewayIntentBits, SlashCommandBuilder, Routes, PermissionFlagsBits } = require("discord.js");
const { REST } = require("@discordjs/rest");
const cron = require("node-cron");
const fs = require("fs");

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

// Helper: load/save schedules
const scheduleFile = "./schedule.json";
function loadSchedules() {
  return JSON.parse(fs.readFileSync(scheduleFile, "utf-8"));
}
function saveSchedules(data) {
  fs.writeFileSync(scheduleFile, JSON.stringify(data, null, 2));
}

// Register commands
const commands = [
  // Manual parlay
  new SlashCommandBuilder()
    .setName("parlay")
    .setDescription("Send a parlay")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(o =>
      o.setName("message")
       .setDescription("Parlay details")
       .setRequired(true)
    )
    .addUserOption(o =>
      o.setName("user")
       .setDescription("Send to a user")
    )
    .addRoleOption(o =>
      o.setName("role")
       .setDescription("Send to a role")
    )
    .addChannelOption(o =>
      o.setName("channel")
       .setDescription("Send to a channel")
    ),

  // Add scheduled parlay
  new SlashCommandBuilder()
    .setName("add_parlay")
    .setDescription("Add a scheduled parlay")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(o => o.setName("day").setDescription("Day of week").setRequired(true))
    .addStringOption(o => o.setName("time").setDescription("Time (e.g., 2:30 PM)").setRequired(true))
    .addStringOption(o => o.setName("message").setDescription("Parlay text").setRequired(true))
    .addChannelOption(o => o.setName("channel").setDescription("Channel to post in").setRequired(true)),

  // Remove schedule
  new SlashCommandBuilder()
    .setName("remove_parlay")
    .setDescription("Remove a scheduled parlay")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addIntegerOption(o => o.setName("id").setDescription("Schedule ID").setRequired(true)),

  // List schedules
  new SlashCommandBuilder()
    .setName("list_parlays")
    .setDescription("List scheduled parlays")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
].map(c => c.toJSON());

const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);

(async () => {
  try {
    await rest.put(
      Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
      { body: commands }
    );
    console.log("Registered commands");
  } catch (e) {
    console.error(e);
  }
})();

// Handle commands
client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const { commandName } = interaction;

  if (commandName === "parlay") {
    const msg = interaction.options.getString("message");
    const user = interaction.options.getUser("user");
    const role = interaction.options.getRole("role");
    const channel = interaction.options.getChannel("channel");

    const text = `📊 **New Parlay** 📊\n\n${msg}`;

    if (user) await user.send(text).catch(() => {});
    if (channel) await channel.send(text).catch(() => {});

    if (role) {
      const members = await interaction.guild.members.fetch();
      members.filter(m => m.roles.cache.has(role.id))
        .forEach(m => m.send(text).catch(() => {}));
    }

    await interaction.reply({ content: "Sent parlay", ephemeral: true });
  }

  else if (commandName === "add_parlay") {
    const day = interaction.options.getString("day");
    const time = interaction.options.getString("time");
    const message = interaction.options.getString("message");
    const channel = interaction.options.getChannel("channel");

    const schedules = loadSchedules();
    const id = schedules.length ? schedules[schedules.length - 1].id + 1 : 1;
    schedules.push({ id, day, time, message, channelId: channel.id });
    saveSchedules(schedules);

    await interaction.reply(`Added schedule #${id}`);
  }

  else if (commandName === "remove_parlay") {
    const id = interaction.options.getInteger("id");
    let schedules = loadSchedules();
    schedules = schedules.filter(s => s.id !== id);
    saveSchedules(schedules);
    await interaction.reply(`Removed schedule #${id}`);
  }

  else if (commandName === "list_parlays") {
    const schedules = loadSchedules();
    if (!schedules.length) return interaction.reply("No scheduled parlays.");
    const list = schedules.map(s => `#${s.id} — **${s.day} @ ${s.time}** in <#${s.channelId}>`).join("\n");
    await interaction.reply(list);
  }
});

// Scheduled posting
const daysOfWeek = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

client.on("ready", () => {
  console.log(`${client.user.tag} online`);

  cron.schedule("* * * * *", async () => {
    const now = new Date();
    const currentDay = daysOfWeek[now.getDay()];
    const hour = now.getHours() % 12 || 12;
    const minutes = now.getMinutes().toString().padStart(2, "0");
    const ampm = now.getHours() >= 12 ? "PM" : "AM";
    const currentTime = `${hour}:${minutes} ${ampm}`;

    const schedules = loadSchedules();
    for (const s of schedules) {
      if (s.day === currentDay && s.time === currentTime) {
        try {
          const chan = await client.channels.fetch(s.channelId);
          if (chan) chan.send(`📊 **Scheduled Parlay** 📊\n\n${s.message}`);
        } catch {}
      }
    }
  });
});

client.login(process.env.TOKEN);
