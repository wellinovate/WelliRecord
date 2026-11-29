import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const { Schema } = mongoose;

const accountSchema = new Schema(
  {
    accountType: {
      type: String,
      enum: ["user", "organization"],
      required: true,
      index: true,
    },

    role: {
      type: String,
      enum: [
        "patient",
        "provider",
        "doctor",
        "nurse",
        "caregiver",
        "staff",
        "admin",
        "provider_admin",
        // Provider verification reviewers. Promote an existing account with scripts/set-reviewer-role.js.
        "reviewer",
        "senior_reviewer",
        "compliance_admin",
      ],
      required: function () {
        return this.accountType === "user";
      },
      default: null,
      index: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },

    password: {
      type: String,
      required: true,
      minlength: 8,
      select: false,
    },

    phone: {
      type: String,
      trim: true,
      default: null,
    },

    img: {
      type: String,
      default: null,
    },

    isAdmin: {
      type: Boolean,
      default: false,
    },

    isVerified: {
      type: Boolean,
      default: false,
    },

    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    verificationTokenHash: {
      type: String,
      default: null,
      index: true,
    },
    verificationTokenExpiresAt: {
      type: Date,
      default: null,
    },
    verificationLastSentAt: {
      type: Date,
      default: null,
    },

    resetPasswordTokenHash: {
      type: String,
      default: null,
      index: true,
    },
    resetPasswordTokenExpiresAt: {
      type: Date,
      default: null,
    },
    resetPasswordLastSentAt: {
      type: Date,
      default: null,
    },

    status: {
      type: String,
      enum: ["active", "suspended", "pending", "disabled"],
      default: "pending",
      index: true,
    },

    patientIdentityId: {
      type: Schema.Types.ObjectId,
      ref: "PatientIdentity",
      default: null,
      index: true,
    },

    // Set only on synthetic accounts created for a dependant/child
    // profile (see modules/dependants). Points at the parent's own
    // Account. null for every regular account. This account can never
    // log in on its own — see isActive/status below — managedBy exists
    // so dependant accounts can be filtered out of anything that lists
    // or notifies real login-capable accounts.
    managedBy: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      default: null,
      index: true,
    },

    // Set only on the practice account of an independent practitioner
    // (a certified doctor, lab scientist, ... who is also a patient).
    // Points at that person's own patient Account. The practice account
    // owns the provider-side profile and data, exactly like an organization
    // owner, but it has a generated email and a random password and cannot
    // be logged into: the person reaches it from their patient login by
    // switching context (modules/practitioners). null for every other account.
    practiceOf: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      default: null,
    },

    lastLoginAt: {
      type: Date,
      default: null,
    },

    passwordChangedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

accountSchema.set("toJSON", { virtuals: true });
accountSchema.set("toObject", { virtuals: true });

accountSchema.virtual("profile", {
  refPath: "profileModel",
  localField: "_id",
  foreignField: "accountId",
  justOne: true,
});

accountSchema.virtual("profileModel").get(function () {
  return this.accountType === "organization"
    ? "OrganizationProfile"
    : "UserProfile";
});

accountSchema.pre("save", async function () {
  if (!this.isModified("password")) return;

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  this.passwordChangedAt = new Date();
});

accountSchema.methods.comparePassword = async function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

accountSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

accountSchema.statics.findByEmailWithPassword = function (email) {
  return this.findOne({ email })
    .select(
      "+password email accountType role status isActive img phone isVerified patientIdentityId practiceOf lastLoginAt passwordChangedAt createdAt updatedAt"
    )
    .exec();
};

// One account per phone number. Partial, so accounts with no phone do not collide on null.
// The name is new on purpose: an index named phone_1 already exists with different options,
// and Mongoose silently keeps the old one when a same-named index has other options.
accountSchema.index(
  { phone: 1 },
  { name: "phone_unique_partial", unique: true, partialFilterExpression: { phone: { $type: "string" } } },
);

// A sparse unique index still counts an explicit null as a value, so only one
// account could ever have practiceOf: null. Index it only when it holds an id.
accountSchema.index(
  { practiceOf: 1 },
  { unique: true, partialFilterExpression: { practiceOf: { $type: "objectId" } } },
);

export const Account = mongoose.model("Account", accountSchema);
