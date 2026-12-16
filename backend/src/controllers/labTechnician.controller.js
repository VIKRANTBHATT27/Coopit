import { User, LabTechnician, Staff } from "../models/index.js";
import APIError from "../utils/ApiError.utils.js";
import deleteUserAvatar from "../infrastructure/cloudinary.js";

import 'dotenv/config';
import ApiResponse from "../utils/ApiResponse.utils.js";
import mongoose from "mongoose";

export const handleGetLabTechnician = async (req, res, next) => {
    try {
        const { staffId } = req.user;

        const labTechnician = await LabTechnician.findOne({ staffId });

        if (!labTechnician) {
            return next(
                new APIError(404, "Lab Technician record not found.")
            );
        }

        return res.status(200).json({
            success: true,
            data: labTechnician
        });

    } catch (err) {
        return next(err);
    }
};

export const handleGetLabTechDetails = async (req, res, next) => {
    try {
        const { staffId } = req.parsedParams;

        const staff = await Staff.exists({ _id: staffId });

        if (!staff) {
            return next(
                new APIError(404, "No staff record found")
            );
        }

        const labTechDetails = await LabTechnician.findOne({ staffId })
            .populate({
                path: "staffId",
                populate: {
                    path: "userId"
                }
            })
            .lean();

        if (!labTechDetails) {
            return next(
                new APIError(404, "No lab technician record found")
            );
        }

        return res.status(200).json({
            message: "details of lab technician",
            data: labTechDetails
        });

    } catch (err) {
        return next(err);
    }
};


export const handleCreateLabTechnician = async (req, res, next) => {
    try {
        const { staffId } = req.parsedParams;

        const [staffExists, labTechnicianExists] = await Promise.all([
            Staff.exists({
                _id: staffId,
                role: "LAB_TECHNICIAN"
            }).lean(),
            LabTechnician.exists({ staffId }).lean()
        ]);

        if (!staffExists) {
            return next(
                new APIError(404, "Staff Record not found")
            );
        }

        if (labTechnicianExists) {
            return next(
                new APIError(409, "Lab Technician already exists")
            );
        }

        const labTech = await LabTechnician.create({
            ...req.parsedBody,
            staffId
        });

        await labTech.populate({
            path: "staffId",
            populate: {
                path: "userId"
            }
        });

        return res.status(201).json({
            message: "lab technician record created",
            data: labTech
        });

    } catch (err) {
        return next(err);
    }
};

export const handleUpdateLabTechnician = async (req, res, next) => {
    try {
        const { labTechnicianId } = req.parsedParams;

        const updatedLabTechnician = await LabTechnician.findByIdAndUpdate(
            labTechnicianId,
            { $set: { ...req.parsedBody } },
            { returnDocument: "after", runValidators: true }
        ).populate({
            path: "staffId",
            populate: {
                path: "userId"
            }
        });;

        if (!updatedLabTechnician) {
            return next(
                new APIError(404, "Lab Technician record not found.")
            );
        }

        return res.status(200).json({
            message: "lab technician updated successfully",
            data: updatedLabTechnician
        });
    } catch (err) {
        return next(err);
    }
};

export const handleUploadAvatar = async (req, res, next) => {
    try {
        const { staffId } = req.user;

        const updatedLabTech = await LabTechnician.findOneAndUpdate(
            { staffId },
            {
                $set: {
                    pfp_url: req.pfpAvatarURL,
                    pfp_publicId: req.pfpAvatarPublicId
                }
            },
            { returnDocument: "after", runValidators: true }
        );

        if (!updatedLabTech) {
            return next(
                new APIError(404, "Lab Technician record not found")
            );
        }

        return res.status(200).json({
            message: "Successfully uploaded profile image",
            url: updatedLabTech.pfp_url
        });

    } catch (err) {
        return next(err);
    }
};

export const handleDeleteAvatar = async (req, res, next) => {
    try {
        const { staffId } = req.user;

        const labTech = await LabTechnician.findOne({ staffId });

        if (!labTech) {
            return next(
                new APIError(404, "No lab technician record found")
            );
        }

        const result = await deleteUserAvatar(labTech.pfp_publicId);

        if (!result) {
            return res.status(500).json({
                sucess: false,
                err: "Failed to delete image from cloudinary"
            });
        }

        labTech.pfp_publicId = undefined;
        labTech.pfp_url = "/public/default-pfp/default-lab-technician.png";

        await labTech.save();

        return res.status(200).json({
            message: "successfully deleted profile image",
            data: labTech
        });

    } catch (err) {
        return next(err);
    }
};

export const handleGetLabTechByDept = async (req, res, next) => {
    const { department, page, limit } = req.parsedQuery;
    const { hospitalId } = req.user;

    const skip = (page - 1) * limit;

    try {
        const result = await LabTechnician.aggregate([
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
                    "staffDetails.role": "LAB_TECHNICIAN",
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
                            $project: { assignedCheckups: 0, pfp_publicId: 0 }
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

        const { data: allLabTechs = [], totalCount = 0 } = result[0] || {};


        return res.status(200).json(
            new ApiResponse(
                200,
                allLabTechs,
                totalCount === 0 ? "No lab-technician record found" : "successfully fetched all the  lab-technicians",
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