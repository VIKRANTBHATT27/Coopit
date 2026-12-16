import { Doctor, Staff } from "../models/index.js";
import APIError from "../utils/ApiError.utils.js";
import deleteUserAvatar from "../infrastructure/cloudinary.js";
import ApiResponse from "../utils/ApiResponse.utils.js";
import mongoose from "mongoose";

export const handleCreateDoctor = async (req, res, next) => {
    try {
        const { staffId } = req.parsedParams;

        const [staffExists, doctorExists] = await Promise.all([
            Staff.exists({
                _id: staffId,
                role: "DOCTOR"
            }).lean(),
            Doctor.exists({ staffId }).lean()
        ]);

        if (!staffExists) {
            return next(
                new APIError(404, "Staff Record not found")
            );
        }

        if (doctorExists) {
            return next(
                new APIError(409, "Doctor already exists")
            );
        }

        const doctor = await Doctor.create({
            ...req.parsedBody,
            staffId
        });

        await doctor.populate({
            path: "staffId",
            populate: {
                path: "userId"
            }
        });

        return res.status(201).json({
            message: "successfully created doctor record",
            data: doctor
        });

    } catch (err) {
        return next(err);
    }
};

// export const handleGetDoctor = async (req, res) => {
//      try {
//           const { staffId } = req.parsedParams;

//           const doctor = await doctorModel.findOne({ staffId });
//           if (!doctor) return res.status(400).json({ msg: "no doctor found with this staffId" });

//           return res.status(200).json(labTechi);
//      } catch (err) {
//           console.log("error: ", err);
//           return res.status(400).json({ err: "INTERNAL SERVER ERROR", errorMsg: err.message });
//      }
// };

export const handleGetDoctorDetails = async (req, res, next) => {
    try {
        const { staffId } = req.parsedParams;

        const doctorDetails = await Doctor.findOne({ staffId })
            .populate({
                path: "staffId",
                populate: {
                    path: "userId",
                    select: "-passwordHash -phoneNumberHash -phoneNumberEnc -phoneIV -phoneAuthTag"
                }
            })
            .lean();

        if (!doctorDetails) {
            return next(
                new APIError(400, "Doctor record not found")
            );
        }

        return res.status(200).json({
            message: "All details of doctor",
            data: doctorDetails
        });

    } catch (err) {
        return next(err);
    }
};

export const handleUpdateDoctor = async (req, res, next) => {
    try {
        const { doctorId } = req.parsedParams;

        const doctor = await Doctor.findByIdAndUpdate(
            doctorId,
            { ...req.parsedBody },
            { returnDocument: "after", runValidators: true }
        );

        if (!doctor) {
            return next(
                new APIError(404, "Doctor record not found")
            );
        }

        return res.status(200).json({
            message: "successfully updated doctor record",
            data: doctor
        });

    } catch (err) {
        return next(err);
    }
};

export const handleUploadAvatar = async (req, res, next) => {
    try {
        const { staffId } = req.user;

        const pfp_url = req.pfpAvatarURL;
        const pfp_publicId = req.pfpAvatarPublicId;

        const doctor = await Doctor.findOneAndUpdate(
            { staffId },
            { $set: { pfp_url, pfp_publicId } },
            { returnDocument: "after" }
        );

        if (!doctor) {
            return next(
                new APIError(404, "Doctor record not found")
            );
        }

        return res.status(200).json({
            message: "Successfully uploaded avatar",
            url: doctor.pfp_url
        });

    } catch (err) {
        return next(err);
    }
};

export const handleDeleteAvatar = async (req, res, next) => {
    try {
        const { staffId } = req.user;

        const doctor = await Doctor.findOne({ staffId });

        if (!doctor) {
            return next(
                new APIError(404, "Doctor record not found")
            );
        }

        if (!doctor.pfp_publicId) {
            return next(
                new APIError(400, "Doesn't have custom profile picture")
            );
        }

        const result = await deleteUserAvatar(doctor.pfp_publicId);

        if (!result) {
            return next(
                new APIError(500, "Failed to delete avatar")
            );
        }

        doctor.pfp_publicId = null;
        doctor.pfp_url = "/public/default-pfp/default-doctor.png";

        await doctor.save();

        return res.status(200).json({
            messae: "successfully deleted avatar"
        });

    } catch (err) {
        return next(err);
    }
};

// show all the disease case
export const handleGetDiseaseCase = async (req, res) => {
    try {
        const allDiseaseCase = await diseaseCaseModel.find({ diagnosedBy: req.params.doctorId });

        return res.status(200).json(allDiseaseCase);
    } catch (err) {
        console.log("error: ", err);
        return res.status(500).json({ err: "INTERNAL SERVER ERROR", errorMsg: err.message });
    }
};

// approve and disapprove the disease 
// export const handleApproveMedicalCase = async (req, res) => {
//      try {
//           const medicalCase = await MedicalCase.findByIdAndUpdate(req.params.diseaseId,
//                { $set: { status: "Approved" } },
//                { returnDocument: "after" }
//           );

//           return res.status(204).json({ msg: "successfully updated", Id: diseaseCase._id });
//      } catch (err) {
//           console.log("error: ", err.message);
//           return res.status(500).json({ err: "INTERNAL SERVER ERROR", errorMsg: err.message });
//      }
// };

// pick those only checkups which have labResults
export const handleGetAllCheckups = async (req, res) => {
    try {
        const allCheckUps = await checkupModel.find({ doctorId: req.params.doctorId });

        return res.status(200).json(allCheckUps);
    } catch (err) {
        console.log("error: ", err);
        return res.status(500).json({ err: "INTERNAL SERVER ERROR", errorMsg: err.message });
    }
};

export const handleGetDoctorsByDept = async (req, res, next) => {
    const { department, page, limit } = req.parsedQuery;
    const { hospitalId } = req.user;

    const skip = (page - 1) * limit;

    try {
        const result = await Doctor.aggregate([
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
                    "staffDetails.role": "DOCTOR",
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
                            $project: {
                                licenseNumber: 0,
                                assignedMedicalCases: 0,
                                pfp_publicId: 0
                            }
                        }
                    ]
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

        const { data: allDoctorData = [], totalCount = 0 } = result[0] || {};


        return res.status(200).json(
            new ApiResponse(
                200,
                allDoctorData,
                totalCount === 0 ? "No doctor record found" : "successfully fetched all the doctors",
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