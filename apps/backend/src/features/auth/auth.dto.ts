import { ApiProperty } from "@nestjs/swagger";

export class LoginDto {
  @ApiProperty({ format: "email" })
  email!: string;

  @ApiProperty({ format: "password" })
  password!: string;
}

export class RegistrationDto extends LoginDto {
  @ApiProperty({ enum: [true] })
  consent!: true;

  @ApiProperty()
  consentVersion!: string;
}
