const LocalStrategy = require("passport-local").Strategy;

const AdminUser = require("../models/AdminUser");

function configurePassport(passport) {
  passport.use(
    new LocalStrategy(
      {
        usernameField: "username",
        passwordField: "password"
      },
      async (username, password, done) => {
        try {
          const identifier = String(username || "").toLowerCase().trim();
          const user = await AdminUser.findOne({
            isActive: true,
            $or: [{ username: identifier }, { email: identifier }]
          });

          if (!user) {
            return done(null, false, { message: "Invalid administrator credentials." });
          }

          const passwordMatches = await user.verifyPassword(password);

          if (!passwordMatches) {
            return done(null, false, { message: "Invalid administrator credentials." });
          }

          return done(null, user);
        } catch (error) {
          return done(error);
        }
      }
    )
  );

  passport.serializeUser((user, done) => {
    done(null, user._id);
  });

  passport.deserializeUser(async (id, done) => {
    try {
      const user = await AdminUser.findById(id).select("-passwordHash");
      done(null, user && user.isActive ? user : false);
    } catch (error) {
      done(error);
    }
  });
}

module.exports = configurePassport;
