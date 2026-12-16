import deleteUserAvatar from "../infrastructure/cloudinary.js";
import { Staff, Nurse, Patient, User } from "../models/index.js";
import APIError from "../utils/ApiError.utils.js";
import ApiResponse from "../utils/ApiResponse.utils.js";
import mongoose from "mongoose";

export const handleGetNurse = async (req, res, next) => {
    try {
        const { staffId } = req.user;

        const nurse = await Nurse.findOne({ staffId }).populate({
            path: "staffId",
            populate: {
                path: "userId"
            }
        });

        if (!nurse) {
            return next(
                new APIError(404, "No nurse record found")
            );
        }

        return res.status(200).json({
            data: nurse
        });

    } catch (err) {
        return next(err);
    }
};

export const handleGetNurseDetails = async (req, res, next) => {
    try {
        const { staffId } = req.parsedParams;

        const nurseDetails = await Nurse.findOne({ staffId })
            .populate({
                path: "staffId",
                populate: {
                    path: "userId",
                    select: "-passwordHash -phoneNumberHash -phoneNumberEnc -phoneIV -phoneAuthTag"
                }
            })
            .lean();

        if (!nurseDetails) {
            return next(
                new APIError(400, "Nurse record not found")
            );
        }

        return res.status(200).json({
            message: "All details of nurse",
            data: nurseDetails
        });

    } catch (err) {
        return next(err);
    }
};

export const handleCreateNurse = async (req, res, next) => {
    try {
        const { staffId } = req.parsedParams;

        const [staffExists, nurseExists] = await Promise.all([
            Staff.exists({
                _id: staffId,
                role: "NURSE"
            }).lean(),
            Nurse.exists({ staffId }).lean()
        ]);

        if (!staffExists) {
            return next(
                new APIError(404, "Staff record not found")
            );
        }

        if (nurseExists) {
            return next(
                new APIError(409, "Nurse record already exist")
            );
        }

        const nurse = await Nurse.create({
            ...req.parsedBody,
            staffId
        });

        await nurse.populate({
            path: "staffId",
            populate: {
                path: "userId"
            }
        });

        return res.status(201).json({
            success: true,
            message: "Nurse record created successfully",
            data: nurse
        });

    } catch (err) {
        if (err?.code === 11000) {
            const duplicateFields = Object.keys(err.keyPattern ?? {}).join(", ");
            return next(
                new APIError(
                    409,
                    duplicateFields
                        ? `A nurse record already uses this value for: ${duplicateFields}`
                        : "A nurse record already uses one of these unique values"
                )
            );
        }
        return next(err);
    }
};

export const handleUpdateNurse = async (req, res, next) => {
    try {
        const { nurseId } = req.parsedParams;

        const nurse = await Nurse.findByIdAndUpdate(
            nurseId,
            { $set: { ...req.parsedBody } },
            { returnDocument: "after" }
        );

        if (!nurse) {
            return next(
                new APIError(400, "Nurse record not found")
            );
        }

        return res.status(200).json(
            new ApiResponse(
                200,
                nurse,
                "Nurse record updated successfully"
            )
        );
    } catch (err) {
        return next(err);
    }
};

export const handleUploadAvatar = async (req, res, next) => {
    try {
        const { staffId } = req.user;

        const pfp_url = req.pfpAvatarURL;
        const pfp_publicId = req.pfpAvatarPublicId;

        const nurse = await Nurse.findOneAndUpdate(
            { staffId },
            { $set: { pfp_url, pfp_publicId } },
            { returnDocument: "after" }
        );

        if (!nurse) {
            return next(
                new APIError(404, "Nurse record not found")
            );
        }

        return res.status(200).json({
            message: "Successfully uploaded avatar",
            url: nurse.pfp_url
        });

    } catch (err) {
        return next(err);
    }
};

export const handleDeleteAvatar = async (req, res, next) => {
    try {
        const { staffId } = req.user;

        const nurse = await Nurse.findOne({ staffId });

        if (!nurse) {
            return next(
                new APIError(404, "Nurse record not found")
            );
        }

        if (!nurse.pfp_publicId) {
            return next(
                new APIError(400, "Doesn't have custom profile picture")
            );
        }

        const result = await deleteUserAvatar(nurse.pfp_publicId);

        if (!result) {
            return next(
                new APIError(500, "Failed to delete avatar")
            );
        }

        nurse.pfp_publicId = null;
        nurse.pfp_url = "/public/default-pfp/default-nurse.png";
        await nurse.save();

        return res.status(200).json({
            message: "successfully deleted avatar"
        });

    } catch (err) {
        return next(err);
    }
};

export const handleGetNursesByDept = async (req, res, next) => {
    const { department, page, limit } = req.parsedQuery;
    const { hospitalId } = req.user;

    const skip = (page - 1) * limit;

    try {
        const result = await Nurse.aggregate([
            {
                $lookup: {
                    from: "staffs",
                    localField: "staffId",
                    foreignField: "_id",
                    as: "staffDetails"
                }
            },

            {
                $unwind: "$staffDetails"
            },

            {
                $lookup: {
                    from: "users",
                    localField: "staffDetails.userId",
                    foreignField: "_id",
                    pipeline: [
                        {
                            $project: {
                                firstName: 1,
                                middleName: 1,
                                lastName: 1
                            }
                        }
                    ],
                    as: "userDetails"
                }
            },

            {
                $unwind: "$userDetails"
            },

            {
                $match: {
                    "staffDetails.hospitalId": new mongoose.Types.ObjectId(hospitalId),
                    "staffDetails.department": department,
                    "staffDetails.role": "NURSE",
                    "staffDetails.status": "ACTIVE"
                }
            },

            {
                $sort:
                {
                    createdAt: -1,
                    _id: 1
                }
            },

            {
                $facet: {
                    metadata: [{ $count: "totalCount" }],
                    data: [
                        { $skip: skip },
                        { $limit: limit },
                        {
                            $project: { assignedPatients: 0, pfp_publicId: 0 }
                        }
                    ],
                }
            },

            {
                $project: {
                    data: 1,
                    totalCount: {
                        $ifNull: [{ $arrayElemAt: ["$metadata.totalCount", 0] }, 0]
                    },
                    page: { $literal: page },
                    limit: { $literal: limit }
                }
            }
        ]);

        const { data: allNurseData = [], totalCount = 0 } = result[0] || {};


        return res.status(200).json(
            new ApiResponse(
                200,
                allNurseData,
                totalCount === 0 ? "No nurse record found" : "successfully fetched all the nurses",
                {
                    totalCount,
                    page,
                    limit,
                    totalPages: Math.ceil(totalCount / limit),
                    hasNextPage: page < Math.ceil(totalCount / limit),
                    hasPrevPage: page > 1
                }
            )
        );

    } catch (err) {
        return next(err);
    }
};


// export const handlePatientCheckUp = async (req, res) => {
//      if (!req.body || Object.keys(req.body).length === 0)
//           return res.status(400).json({ msg: "no data is provided!" });

//      const { diseaseCaseId, patientId, doctorId } = req.body;

//      if (!diseaseCaseId || !mongoose.Types.ObjectId.isValid(diseaseCaseId))
//           return res.status(400).json({ err: "invalid Disease Id" });

//      if (!patientId || !mongoose.Types.ObjectId.isValid(patientId))
//           return res.status(400).json({ err: "invalid patient Id" });

//      if (!doctorId || !mongoose.Types.ObjectId.isValid(doctorId))
//           return res.status(400).json({ err: "invalid Doctor Id" });

//      try {
//           const parsedData = checkupSchema.parse(req.body);

//           const [diseaseCase, patient, doctor] = await Promise.all([
//                diseaseCaseModel.findById(diseaseCaseId),
//                patientModel.findById(patientId),
//                doctorModel.findById(doctorId)
//           ]);

//           if (!diseaseCase) return res.status(404).json({ err: "disease case not found!" });
//           if (!patient) return res.status(404).json({ err: "Patient not found" });
//           if (!doctor) return res.status(404).json({ err: "Doctor not found" });

//           const response = await checkupModel.create(parsedData);

//           return res.status(201).json({ msg: "successfully created a check-up", Id: response._id });
//      } catch (err) {
//           console.log("error: ", err.message);
//           return res.status(500).json({ err: "INTERNAL SERVER ERROR" });
//      }
// };